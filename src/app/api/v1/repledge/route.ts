import { vendorAccounts } from '@/server/services/vendorInterest';
import { todayInIndia } from '@/domain/dates';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { writeAuditLog } from '@/server/audit';
import { db } from '@/server/db';
import {
  RepledgeStatus,
  RepledgeEventType,
  Direction,
  FlowKind,
  PayMode,
  PayRefType,
  LocationType,
  Metal,
  InterestType,
  RatePeriod,
} from '@prisma/client';
import { GlPostingService } from '@/server/services/glPosting';
import { glAccountForPayMode } from '@/server/services/girviCompliance';
import { writeLog } from '@/server/services/activityLog';
import { splitPaise } from '@/domain/splitPaise';
import { paiseToRupees, rupeesToPaise } from '@/domain/money';
import { parsePurityToPctAndPpt } from '@/domain/girvi/girviValuation';
import { guard } from '@/server/guard';
import { dayNumber } from '@/server/services/numbers';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const search = searchParams.get('search')?.trim() || '';
    const status = searchParams.get('status') as RepledgeStatus | 'ALL' | null;
    const sort = searchParams.get('sort') || 'createdAt:desc';
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '20', 10)));
    const skip = (page - 1) * limit;

    const whereClause: any = {};
    if (status && status !== 'ALL') {
      whereClause.status = status;
    }

    if (search) {
      whereClause.OR = [
        { loanNo: { contains: search } },
        { vendorRefNo: { contains: search } },
      ];
    }

    // Parse multi-level sorting e.g. "amount:desc,date:desc"
    const sortParts = sort.split(',').map((part) => {
      const [field, dir] = part.split(':');
      const direction = dir?.toLowerCase() === 'asc' ? 'asc' : 'desc';
      if (field === 'amount') return { principalPaise: direction };
      if (field === 'date') return { date: direction };
      return { createdAt: direction };
    });

    const [loans, total] = await Promise.all([
      db.repledgeLoan.findMany({
        where: whereClause,
        include: {
          links: true,
          events: true,
        },
        orderBy: sortParts as any,
        skip,
        take: limit,
      }),
      db.repledgeLoan.count({ where: whereClause }),
    ]);

    const allGirviIds = Array.from(new Set(loans.flatMap((l) => l.links.map((k) => k.girviId))));
    const girvis =
      allGirviIds.length > 0
        ? await db.girviLoan.findMany({
            where: { id: { in: allGirviIds } },
            include: { customer: true, items: true },
          })
        : [];
    const girviMap = new Map(girvis.map((g) => [g.id, g]));
    const accounts = await vendorAccounts(db, loans, todayInIndia());
    const partners = await db.tradePartner.findMany({ where: { id: { in: loans.map((l) => l.vendorId) } }, select: { id: true, name: true } });

    const formatted = loans.map((l) => {
      let totalGrossWeightMg = 0;
      let totalNetWeightMg = 0;

      for (const link of l.links) {
        totalNetWeightMg += link.weightNetMg;
        totalGrossWeightMg += link.weightNetMg; // Fallback estimate
      }

      // Vendor monthly interest calculation from basis points (e.g. 150 bp = 1.5%)
      const vendorRatePct = (l.rateBp || 150) / 100;
      const vendorMonthlyInterestPaise =
        (l.principalPaise * BigInt(Math.round(vendorRatePct * 100))) / BigInt(10000);

      let customerMonthlyInterestPaise = 0n;
      const linkedGirvis = l.links.map((link) => {
        const g = girviMap.get(link.girviId);
        const custRate = g ? Number(g.interestRatePerMonthPct) : 0;
        const custMonthlyPaise = g
          ? (g.principalPaise * BigInt(Math.round(custRate * 100))) / BigInt(10000)
          : 0n;
        if (!link.returnedOn) {
          customerMonthlyInterestPaise += custMonthlyPaise;
        }
        return {
          linkId: link.id,
          girviId: link.girviId,
          loanNo: g?.loanNo || '',
          customerName: g?.customer?.name || 'Unknown Customer',
          customerPhone: g?.customer?.phone || '',
          customerRelation: g?.customer?.relationName
            ? `${g.customer.relationType}: ${g.customer.relationName}`
            : '',
          customerPrincipalRupees: g ? paiseToRupees(g.principalPaise) : 0,
          customerRatePct: custRate,
          allocatedPrincipalRupees: paiseToRupees(link.allocatedPrincipalPaise),
          recallStatus: link.recallStatus,
          items:
            g?.items.map((it) => ({
              ornamentType: it.ornamentType,
              grossWeightGrams: (it.grossWeightMg / 1000).toFixed(3),
              netWeightGrams: (it.netWeightMg / 1000).toFixed(3),
            })) || [],
          weightNetGrams: (link.weightNetMg / 1000).toFixed(3),
          returnedOn: link.returnedOn ? link.returnedOn.toISOString().split('T')[0] : null,
        };
      });

      const netMonthlySpreadPaise = customerMonthlyInterestPaise - vendorMonthlyInterestPaise;

      return {
        id: l.id,
        loanNo: l.loanNo,
        vendorId: l.vendorId,
        vendorRefNo: l.vendorRefNo || null,
        principalPaise: l.principalPaise.toString(),
        metal: l.metal,
        interestType: l.interestType,
        vendorName: partners.find((p) => p.id === l.vendorId)?.name ?? l.vendorId,
        rateBp: l.rateBp,
        ratePeriod: l.ratePeriod,
        repledgeDate: l.date ? l.date.toISOString().split('T')[0] : l.createdAt.toISOString().split('T')[0],
        dueDate: l.dueDate ? l.dueDate.toISOString().split('T')[0] : null,
        status: l.status,
        notes: l.notes || null,
        totalGrossWeightMg,
        totalNetWeightMg,
        financierMonthlyInterestPaise: vendorMonthlyInterestPaise.toString(),
        interestDuePaise: l.status === 'CLOSED' ? '0' : accounts.get(l.id)!.interestDuePaise.toString(),
        principalOpenPaise: accounts.get(l.id)!.principalOpenPaise.toString(),
        vendorMonthlyInterestPaise: vendorMonthlyInterestPaise.toString(),
        customerMonthlyInterestPaise: customerMonthlyInterestPaise.toString(),
        netMonthlySpreadPaise: netMonthlySpreadPaise.toString(),
        linkedLoansCount: l.links.length,
        linkedGirvis,
        createdAt: l.createdAt.toISOString(),
      };
    });

    return NextResponse.json({
      ok: true,
      data: formatted,
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
    });
  } catch (error: any) {
    console.error('Fetch repledge loans error:', error);
    return NextResponse.json({ ok: false, error: 'Failed to fetch repledge loans' }, { status: 500 });
  }
}

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const {
      vendorId,
      loanNo,
      vendorRefNo,
      principalPaise,
      principalRupees,
      metal = 'GOLD',
      interestType = 'SIMPLE',
      rateBp = 150, // 1.5% per month
      ratePeriod = 'MONTH',
      repledgeDate,
      dueDate,
      girviId,
      selectedGirviIds,
      allocations, // optional { [girviId]: rupees }
      itemIds = [],
      weightNetMg = 0,
      weightFineMg = 0,
      valuePaise = 0,
      fundAccountId,
      paymentMode = 'BANK',
      packetSealNo,
      notes,
    } = body;

    if (!vendorId) {
      return NextResponse.json({ ok: false, error: 'Vendor name / ID is required' }, { status: 400 });
    }

    const repDate = repledgeDate ? new Date(repledgeDate) : new Date(todayInIndia());
    const girviIdsToLink: string[] = Array.isArray(selectedGirviIds) && selectedGirviIds.length > 0
      ? selectedGirviIds
      : girviId
      ? [girviId]
      : [];

    const girviLoans = girviIdsToLink.length > 0
      ? await db.girviLoan.findMany({
          where: { id: { in: girviIdsToLink } },
          include: { items: true, customer: true },
        })
      : [];

    if (girviIdsToLink.length > 0 && girviLoans.length !== girviIdsToLink.length) {
      return NextResponse.json({ ok: false, error: 'One or more selected Girvi loans not found' }, { status: 404 });
    }

    const closed = girviLoans.filter((g) => !['ACTIVE', 'PARTIAL', 'OVERDUE'].includes(g.status));
    if (closed.length > 0) {
      return NextResponse.json(
        { ok: false, error: `Only open girvi can go to a vendor. ${closed.map((g) => `${g.loanNo} is ${g.status.toLowerCase()}`).join(', ')}.` },
        { status: 409 },
      );
    }

    const refused = girviLoans.filter((g) => g.notes?.includes('RepledgeConsent: NO'));
    if (refused.length > 0) {
      return NextResponse.json({ ok: false, error: `The customer did not agree to a financier for ${refused.map((g) => g.loanNo).join(', ')}` }, { status: 409 });
    }

    // Prevent double re-pledging any packet currently with a vendor
    if (girviIdsToLink.length > 0) {
      const existingActive = await db.repledgeLink.findMany({
        where: {
          girviId: { in: girviIdsToLink },
          returnedOn: null,
          status: { in: ['PLANNED', 'SENT', 'ACTIVE'] },
          loan: { status: { in: ['PLANNED', 'ACTIVE', 'PARTIAL'] } },
        },
        include: { loan: true },
      });
      if (existingActive.length > 0) {
        return NextResponse.json(
          {
            ok: false,
            error: `Selected Girvi is already with Vendor (${existingActive.map((a) => a.loan.loanNo).join(', ')})`,
          },
          { status: 409 }
        );
      }
    }

    // The vendor amount is what the owner actually received. It is split across the loans so the parts add up to it.
    const enteredPaise =
      principalRupees !== undefined && principalRupees !== null && principalRupees !== ''
        ? rupeesToPaise(parseFloat(principalRupees) || 0)
        : principalPaise
        ? BigInt(principalPaise)
        : null;
    const allocated: bigint[] =
      allocations && girviLoans.length > 0
        ? girviLoans.map((g) => rupeesToPaise(parseFloat(allocations[g.id]) || 0))
        : enteredPaise !== null
        ? splitPaise(enteredPaise, girviLoans.map((g) => g.principalPaise))
        : [];
    const allocatedTotal = allocated.reduce((n, a) => n + a, 0n);
    if (enteredPaise !== null && allocated.length > 0 && allocatedTotal !== enteredPaise) {
      return NextResponse.json({ ok: false, error: 'The split does not add up to the vendor amount' }, { status: 400 });
    }
    const principal = enteredPaise ?? allocatedTotal;
    if (principal <= 0n) {
      return NextResponse.json({ ok: false, error: 'Enter the amount received from the vendor' }, { status: 400 });
    }

    const linkSpecs = girviLoans.map((g, index) => {
      const gNetMg = g.items.reduce((s, it) => s + (it.isReleased ? 0 : it.netWeightMg), 0);
      const gFineMg = g.items.reduce((s, it) => {
        if (it.isReleased) return s;
        const mKind = it.metal === 'SILVER' ? 'SILVER' : 'GOLD';
        const p = parsePurityToPctAndPpt(it.purity, mKind);
        return s + Math.round((it.netWeightMg * p.purityPpt) / 1000);
      }, 0);
      const gValPaise = g.items.reduce((s, it) => s + (it.isReleased ? 0n : it.valuationPaise), 0n);

      return {
        girvi: g,
        itemIds: girviLoans.length === 1 && itemIds.length > 0 ? itemIds : g.items.filter((it) => !it.isReleased).map((it) => it.id),
        weightNetMg: gNetMg || weightNetMg || 0,
        weightFineMg: gFineMg || weightFineMg || 0,
        valuePaise: gValPaise || BigInt(valuePaise || 0),
        allocatedPaise: allocated[index],
      };
    });

    // Resolve storage location for re-pledged vendor items ("VENDOR")
    let vendorLocation = await db.storageLocation.findFirst({
      where: { type: LocationType.VENDOR, active: true },
    });
    if (!vendorLocation) {
      vendorLocation = await db.storageLocation.create({
        data: {
          name: 'With Vendor (Re-Pledge)',
          type: LocationType.VENDOR,
        },
      });
    }

    // A new name is saved as a vendor, so there is one account for each
    const vendorName = String(vendorId).trim();
    if (!(await db.tradePartner.findFirst({ where: { partnerType: 'GIRVI_VENDOR', OR: [{ name: vendorName }, { id: vendorName }] } }))) {
      await db.tradePartner.create({ data: { partnerType: 'GIRVI_VENDOR', name: vendorName.slice(0, 120), defaultRatePerMonthPct: (Number(rateBp) || 150) / 100 } });
    }

    const generatedLoanNo = loanNo?.trim() || (await dayNumber(db, 'RPL', 'vendor_loan'));
    const pm = (paymentMode || 'BANK').toUpperCase();
    const payModeEnum = pm === 'CASH' ? PayMode.CASH : pm === 'UPI' ? PayMode.UPI : PayMode.BANK;

    const [repledgeLoan] = await db.$transaction(async (tx) => {
      const loan = await tx.repledgeLoan.create({
        data: {
          loanNo: generatedLoanNo,
          vendorId,
          vendorRefNo: vendorRefNo?.trim() || null,
          principalPaise: principal,
          offeredTotalPaise: principal,
          receivedPaise: principal,
          packetSealNo: packetSealNo?.trim() || null,
          metal: (metal as Metal) || Metal.GOLD,
          interestType: (interestType as InterestType) || InterestType.SIMPLE,
          rateBp: rateBp || 150,
          ratePeriod: (ratePeriod as RatePeriod) || RatePeriod.MONTH,
          date: repDate,
          dueDate: dueDate ? new Date(dueDate) : null,
          status: RepledgeStatus.ACTIVE,
          notes: notes?.trim() || null,
          createdById: user.id,
        },
      });

      for (const spec of linkSpecs) {
        await tx.repledgeLink.create({
          data: {
            loanId: loan.id,
            girviId: spec.girvi.id,
            itemIds: spec.itemIds,
            weightNetMg: spec.weightNetMg,
            weightFineMg: spec.weightFineMg,
            valuePaise: spec.valuePaise,
            offeredPaise: spec.allocatedPaise,
            allocatedPrincipalPaise: spec.allocatedPaise,
            allocationBasis: girviLoans.length > 1 ? 'PRORATA' : 'MANUAL',
            sentOn: repDate,
            status: 'ACTIVE',
          },
        });

        await tx.girviItem.updateMany({
          where: { girviLoanId: spec.girvi.id, isReleased: false },
          data: { locationId: vendorLocation!.id },
        });

        await tx.custodyMovement.create({
          data: {
            girviId: spec.girvi.id,
            itemIds: spec.itemIds,
            toLocationId: vendorLocation!.id,
            businessDate: repDate,
            reasonCode: 'REPLEDGE_OUT',
            refType: 'REPLEDGE',
            refId: loan.loanNo,
            byUserId: user.id,
            note: `Re-pledged to Vendor: ${vendorId}`,
          },
        });
      }

      await tx.repledgeEvent.create({
        data: {
          loanId: loan.id,
          type: RepledgeEventType.OPEN,
          amountPaise: principal,
          date: repDate,
          note: `Opened with Vendor ${vendorId} (${linkSpecs.length} packet(s))`,
          byUserId: user.id,
        },
      });

      const p = await tx.payment.create({
        data: {
          businessDate: repDate,
          refType: PayRefType.REPLEDGE,
          refId: loan.id,
          direction: Direction.IN,
          flowKind: FlowKind.REPLEDGE_LOAN_IN,
          mode: payModeEnum,
          amountPaise: principal,
          fundAccountId: fundAccountId || null,
          createdById: user.id,
        },
      });

      await GlPostingService.postJournalEntry(tx, {
        journalDate: repDate,
        refType: 'REPLEDGE_OPEN',
        refId: loan.loanNo,
        narration: `Vendor Girvi loan #${loan.loanNo} received from ${vendorId}`,
        createdById: user.id,
        lines: [
          { accountCode: glAccountForPayMode(payModeEnum), debitPaise: principal, creditPaise: 0n },
          { accountCode: '2005', debitPaise: 0n, creditPaise: principal },
        ],
      });

      await writeLog({
        module: 'REPLEDGE',
        entityType: 'REPLEDGE_LOAN',
        entityId: loan.id,
        action: 'REPLEDGE_OPENED',
        after: {
          loanNo: loan.loanNo,
          vendorId,
          principalRupees: paiseToRupees(principal),
          girviCount: linkSpecs.length,
        },
        userId: user.id,
        tx,
      });

      return [loan, p];
    });

    await writeAuditLog({
      userId: user.id,
      action: 'CREATE_REPLEDGE_LOAN',
      entity: 'RepledgeLoan',
      entityId: repledgeLoan.id,
      after: {
        id: repledgeLoan.id,
        loanNo: repledgeLoan.loanNo,
        principalPaise: repledgeLoan.principalPaise.toString(),
      },
    });

    return NextResponse.json({
      ok: true,
      message: `Vendor Girvi lot #${repledgeLoan.loanNo} created for ₹${paiseToRupees(principal).toLocaleString('en-IN')}.`,
      data: {
        ...repledgeLoan,
        principalPaise: repledgeLoan.principalPaise.toString(),
        date: repledgeLoan.date ? repledgeLoan.date.toISOString().split('T')[0] : null,
      },
    });
  } catch (error: any) {
    console.error('Create repledge loan error:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Failed to create repledge loan' }, { status: 500 });
  }
}

export const POST = guard('REPLEDGE_MANAGE', handlePOST, { once: true });
