import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { writeAuditLog } from '@/server/audit';
import { db } from '@/server/db';
import { Metal, GirviStatus, Direction, PayRefType, FlowKind, PayMode, CustomerTag, RelationType } from '@prisma/client';
import { gramsToMg, mgToGrams } from '@/domain/weight';
import { rupeesToPaise, paiseToRupees } from '@/domain/money';
import { PostingRules } from '@/server/services/postingRules';
import { getLiveDashboardRates } from '@/server/services/dailyRates';
import { parsePurityToPctAndPpt, calculateGirviItemValuation } from '@/domain/girvi/girviValuation';
import { getGirviPolicySettings, glAccountForPayMode } from '@/server/services/girviCompliance';
import { GlPostingService } from '@/server/services/glPosting';
import { writeLog } from '@/server/services/activityLog';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const search = searchParams.get('search')?.trim() || '';
    const status = searchParams.get('status') as GirviStatus | 'ALL' | null;
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '20', 10)));
    const skip = (page - 1) * limit;

    const whereClause: any = {};
    if (status && status !== 'ALL') whereClause.status = status;

    if (search) {
      whereClause.OR = [
        { loanNo: { contains: search } },
        { customer: { name: { contains: search } } },
        { customer: { phone: { contains: search } } },
      ];
    }

    const [loans, total, liveRates] = await Promise.all([
      db.girviLoan.findMany({
        where: whereClause,
        include: {
          customer: true,
          items: { include: { location: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      db.girviLoan.count({ where: whereClause }),
      getLiveDashboardRates(),
    ]);

    const formatted = loans.map((l) => {
      let totalGrossWeightMg = 0;
      let totalNetWeightMg = 0;
      let totalValuationPaise = BigInt(0);
      let totalLiveValuationRupees = 0;
      let totalPureGoldGrams = 0;
      let totalPureSilverGrams = 0;

      const itemsFormatted = l.items.map((i) => {
        totalGrossWeightMg += i.grossWeightMg;
        totalNetWeightMg += i.netWeightMg;
        totalValuationPaise += i.valuationPaise;

        // Extract defect if stored in ornamentType format "Ring [Defect: Broken Clasp]"
        let defectType = 'None';
        let cleanName = i.ornamentType;
        const defectMatch = i.ornamentType.match(/\[Defect:\s*([^\]]+)\]/i);
        if (defectMatch) {
          defectType = defectMatch[1].trim();
          cleanName = i.ornamentType.replace(/\[Defect:\s*[^\]]+\]/i, '').trim();
        }

        const metalKind = i.metal === 'SILVER' ? 'SILVER' : 'GOLD';
        const parsedPurity = parsePurityToPctAndPpt(i.purity, metalKind);
        const netGrams = mgToGrams(i.netWeightMg);
        const ratePerGram = metalKind === 'SILVER' ? liveRates.silver999PerGram : liveRates.gold24PerGram;
        const liveCalc = calculateGirviItemValuation({
          metal: metalKind,
          grossWeightGrams: mgToGrams(i.grossWeightMg),
          stoneDeductionGrams: mgToGrams(i.stoneWeightMg),
          purityPct: parsedPurity.purityPct,
          fineRateRupeesPerGram: ratePerGram,
        });

        totalLiveValuationRupees += liveCalc.fullMetalValueRupees;
        if (metalKind === 'SILVER') {
          totalPureSilverGrams += liveCalc.actualPureMetalGrams;
        } else {
          totalPureGoldGrams += liveCalc.actualPureMetalGrams;
        }

        return {
          id: i.id,
          ornamentType: cleanName,
          rawOrnamentType: i.ornamentType,
          defectType,
          metal: i.metal,
          purity: i.purity,
          purityPct: parsedPurity.purityPct,
          fineWeightGrams: liveCalc.actualPureMetalGrams,
          grossWeightGrams: mgToGrams(i.grossWeightMg),
          stoneWeightGrams: mgToGrams(i.stoneWeightMg),
          netWeightGrams: netGrams,
          valuationRupees: paiseToRupees(i.valuationPaise),
          liveValuationRupees: liveCalc.fullMetalValueRupees,
          locationId: i.locationId,
          locationName: i.location?.name || 'Main Safe Locker',
        };
      });

      const principalRupees = paiseToRupees(l.principalPaise);
      const effectiveValuation = totalLiveValuationRupees > 0 ? totalLiveValuationRupees : paiseToRupees(totalValuationPaise);
      const ltvPct = effectiveValuation > 0 ? Math.round((principalRupees / effectiveValuation) * 1000) / 10 : 0;

      return {
        id: l.id,
        loanNo: l.loanNo,
        customerId: l.customerId,
        customerName: l.customer?.name || 'Unknown',
        customerPhone: l.customer?.phone || '',
        customerRelation: l.customer?.relationName ? `${l.customer.relationType}: ${l.customer.relationName}` : '',
        customerCity: l.customer?.city || 'Local',
        date: l.date.toISOString().split('T')[0],
        dueDate: l.dueDate ? l.dueDate.toISOString().split('T')[0] : null,
        principalRupees,
        principalPaise: l.principalPaise.toString(),
        interestRatePerMonthPct: Number(l.interestRatePerMonthPct),
        interestMode: l.interestMode,
        partialMonthRule: l.partialMonthRule,
        minMonths: l.minMonths,
        gracePeriodDays: l.gracePeriodDays,
        status: l.status,
        handoverState: l.handoverState,
        notes: l.notes || '',
        totalGrossWeightGrams: mgToGrams(totalGrossWeightMg),
        totalNetWeightGrams: mgToGrams(totalNetWeightMg),
        totalPureGoldGrams: Math.round(totalPureGoldGrams * 1000) / 1000,
        totalPureSilverGrams: Math.round(totalPureSilverGrams * 1000) / 1000,
        totalValuationRupees: paiseToRupees(totalValuationPaise),
        totalLiveValuationRupees,
        loanAt25SecurityRupees: Math.round(totalLiveValuationRupees * 0.75),
        loanAt50SecurityRupees: Math.round(totalLiveValuationRupees * 0.5),
        ltvPct,
        items: itemsFormatted,
        createdAt: l.createdAt.toISOString(),
      };
    });

    return NextResponse.json({
      ok: true,
      data: formatted,
      rates: liveRates,
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
    });
  } catch (error: any) {
    console.error('Fetch girvi loans error:', error);
    return NextResponse.json({ ok: false, error: 'Failed to fetch girvi loans' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const {
      customerId,
      customer,
      loanNo: customLoanNo,
      principalRupees,
      interestRatePerMonthPct = 1.5,
      interestMode = 'SIMPLE',
      partialMonthRule = 'PRORATA_DAYS',
      minMonths = 1,
      gracePeriodDays = 0,
      disbursementMode = 'CASH',
      cashRupees,
      bankRupees,
      upiRupees,
      cashExceptionNote,
      packetSealNo,
      repledgeConsent = true,
      allocationOrder = 'INTEREST_FIRST',
      loanDate,
      dueDate,
      items = [],
      defaultLocationId,
      notes,
    } = body;

    const pRupees = parseFloat(principalRupees);
    if (!pRupees || pRupees <= 0) {
      return NextResponse.json({ ok: false, error: 'Principal loan amount in Rupees (₹) is required' }, { status: 400 });
    }

    if (!items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ ok: false, error: 'At least one ornament item is required' }, { status: 400 });
    }

    // Resolve or create Customer with complete KYC
    let resolvedCustomerId = customerId;
    if (!resolvedCustomerId && customer) {
      const cleanPhone = (customer.phone || '').trim();
      if (!cleanPhone) {
        return NextResponse.json({ ok: false, error: 'Customer mobile phone is required' }, { status: 400 });
      }

      let existing = await db.customer.findFirst({ where: { phone: cleanPhone } });
      if (!existing) {
        existing = await db.customer.create({
          data: {
            name: (customer.name || 'Girvi Client').trim(),
            nameHindi: customer.nameHindi?.trim() || null,
            phone: cleanPhone,
            altPhone: customer.altPhone?.trim() || null,
            relationType: (customer.relationType as RelationType) || RelationType.FATHER,
            relationName: customer.relationName?.trim() || null,
            address: customer.address?.trim() || null,
            city: customer.city?.trim() || 'Local',
            pincode: customer.pincode?.trim() || null,
            identityDocType: customer.identityDocType?.trim() || 'Aadhaar Card',
            identityDocNumber: customer.identityDocNumber?.trim() || null,
            tag: CustomerTag.STANDARD,
            createdById: user.id,
          },
        });
      }
      resolvedCustomerId = existing.id;
    }

    if (!resolvedCustomerId) {
      return NextResponse.json({ ok: false, error: 'Customer is required' }, { status: 400 });
    }

    const principalPaise = rupeesToPaise(pRupees);
    const lDate = loanDate ? new Date(loanDate) : new Date();
    const policy = await getGirviPolicySettings();

    // Split disbursement resolution (Cash / Bank / UPI)
    const splitCashPaise = cashRupees !== undefined ? rupeesToPaise(parseFloat(cashRupees) || 0) : 0n;
    const splitBankPaise = bankRupees !== undefined ? rupeesToPaise(parseFloat(bankRupees) || 0) : 0n;
    const splitUpiPaise = upiRupees !== undefined ? rupeesToPaise(parseFloat(upiRupees) || 0) : 0n;
    const hasSplit = splitCashPaise + splitBankPaise + splitUpiPaise > 0n;

    if (hasSplit && splitCashPaise + splitBankPaise + splitUpiPaise !== principalPaise) {
      return NextResponse.json(
        { ok: false, error: 'Split disbursement (Cash + Bank + UPI) must equal total principal amount.' },
        { status: 400 }
      );
    }

    const effectiveCashPaise = hasSplit
      ? splitCashPaise
      : disbursementMode?.toUpperCase() === 'CASH'
      ? principalPaise
      : 0n;

    const cashOverLimit = effectiveCashPaise >= policy.cashLimitPaise;
    if (cashOverLimit && policy.strictCashBlock && !cashExceptionNote?.trim()) {
      return NextResponse.json(
        {
          ok: false,
          code: 'CASH_LIMIT_EXCEEDED',
          error: `Income-tax s.185/188 alert: Cash disbursement ₹${paiseToRupees(effectiveCashPaise).toLocaleString('en-IN')} meets/exceeds ₹${paiseToRupees(policy.cashLimitPaise).toLocaleString('en-IN')}. Use Bank/UPI or record CA-approved exception note.`,
        },
        { status: 400 }
      );
    }

    let generatedLoanNo = customLoanNo?.toString().trim();
    if (generatedLoanNo) {
      const dup = await db.girviLoan.findUnique({ where: { loanNo: generatedLoanNo } });
      if (dup) {
        return NextResponse.json(
          { ok: false, error: `Girvi No. ${generatedLoanNo} already exists. Please use a unique number.` },
          { status: 409 }
        );
      }
    } else {
      const counter = await db.counter.upsert({
        where: { key: `girvi_loan_${lDate.getFullYear()}` },
        update: { nextValue: { increment: 1 } },
        create: { key: `girvi_loan_${lDate.getFullYear()}`, nextValue: 2 },
      });
      generatedLoanNo = `GIR-${lDate.getFullYear()}-${String(counter.nextValue - 1).padStart(4, '0')}`;
    }

    const liveRates = await getLiveDashboardRates();

    // Resolve default Vault Location
    let targetLocationId = defaultLocationId;
    if (!targetLocationId) {
      const vaultLoc = await db.storageLocation.findFirst({ where: { type: 'VAULT', active: true } });
      targetLocationId = vaultLoc?.id || null;
    }

    const metaParts: string[] = [];
    if (packetSealNo?.trim()) metaParts.push(`Seal: ${packetSealNo.trim()}`);
    if (allocationOrder) metaParts.push(`Alloc: ${allocationOrder}`);
    metaParts.push(`RepledgeConsent: ${repledgeConsent ? 'YES' : 'NO'}`);
    if (cashOverLimit && cashExceptionNote?.trim()) metaParts.push(`CashNote: ${cashExceptionNote.trim()}`);
    const combinedNotes = [notes?.trim(), metaParts.length ? `[${metaParts.join(' | ')}]` : null]
      .filter(Boolean)
      .join(' ');

    const [loan] = await db.$transaction(async (tx) => {
      // 1. Create GirviLoan
      const newLoan = await tx.girviLoan.create({
        data: {
          loanNo: generatedLoanNo,
          customerId: resolvedCustomerId,
          date: lDate,
          dueDate: dueDate ? new Date(dueDate) : null,
          principalPaise,
          interestRatePerMonthPct: parseFloat(interestRatePerMonthPct) || 1.5,
          interestMode: (interestMode || 'SIMPLE').toString(),
          partialMonthRule: (partialMonthRule || 'PRORATA_DAYS').toString(),
          minMonths: parseInt(minMonths, 10) || 1,
          gracePeriodDays: parseInt(gracePeriodDays, 10) || 0,
          status: GirviStatus.ACTIVE,
          handoverState: 'ACTIVE',
          notes: combinedNotes || null,
          createdById: user.id,
        },
      });

      // 1b. Initial GirviTranche (ORIGINAL)
      await tx.girviTranche.create({
        data: {
          girviId: newLoan.id,
          seqNo: 1,
          kind: 'ORIGINAL',
          principalOpenPaise: principalPaise,
          interestType: (interestMode || 'SIMPLE').toString().includes('COMPOUND') ? 'COMPOUND' : 'SIMPLE',
          ratePerMonthPct: parseFloat(interestRatePerMonthPct) || 1.5,
          compounding: 'MONTHLY',
          startDate: lDate,
          dueDate: dueDate ? new Date(dueDate) : null,
          status: 'OPEN',
        },
      });

      // 2. Create GirviItems with Grams -> Mg & defect annotations
      const postingCollateral: Array<{ metal: 'GOLD' | 'SILVER'; purityPpt: number; grossWeightMg: number; fineWeightMg: number }> = [];

      for (const item of items) {
        const grossGrams = parseFloat(item.grossWeightGrams) || 0;
        const stoneGrams = parseFloat(item.stoneWeightGrams) || 0;
        const grossMg = gramsToMg(grossGrams);
        const stoneMg = gramsToMg(stoneGrams);
        const netMg = Math.max(0, grossMg - stoneMg);

        let ornamentTitle = (item.ornamentType || 'Gold Ornament').trim();
        if (item.defectType && item.defectType !== 'None') {
          ornamentTitle = `${ornamentTitle} [Defect: ${item.defectType}]`;
        }

        const isSilver =
          item.metal === 'SILVER' ||
          item.metal === Metal.SILVER ||
          (item.purity && item.purity.toString().toUpperCase().includes('SILVER'));
        const metalKind: 'GOLD' | 'SILVER' = isSilver ? 'SILVER' : 'GOLD';

        const purityInput =
          item.purityPct !== undefined && item.purityPct !== null && item.purityPct !== ''
            ? Number(item.purityPct)
            : item.purity;
        const parsedPurity = parsePurityToPctAndPpt(purityInput, metalKind);

        const ratePerGram =
          item.rateRupeesPerGram && Number(item.rateRupeesPerGram) > 0
            ? Number(item.rateRupeesPerGram)
            : metalKind === 'SILVER'
            ? liveRates.silver999PerGram
            : liveRates.gold24PerGram;

        const valCalc = calculateGirviItemValuation({
          metal: metalKind,
          grossWeightGrams: grossGrams,
          stoneDeductionGrams: stoneGrams,
          purityPct: parsedPurity.purityPct,
          fineRateRupeesPerGram: ratePerGram,
        });

        const explicitValuation = parseFloat(item.valuationRupees);
        const resolvedValuationRupees =
          !isNaN(explicitValuation) && explicitValuation > 0
            ? explicitValuation
            : valCalc.fullMetalValueRupees;

        const valuationPaise = rupeesToPaise(resolvedValuationRupees);
        const currentMarketValuePaise = rupeesToPaise(valCalc.fullMetalValueRupees);

        const fineWeightMg = Math.round((netMg * parsedPurity.purityPpt) / 1000);
        postingCollateral.push({
          metal: metalKind,
          purityPpt: parsedPurity.purityPpt,
          grossWeightMg: grossMg,
          fineWeightMg,
        });

        const purityDisplay =
          item.purity && item.purity.toString().trim()
            ? item.purity.toString().trim().slice(0, 20)
            : `${parsedPurity.purityPct}%`;

        await tx.girviItem.create({
          data: {
            girviLoanId: newLoan.id,
            ornamentType: ornamentTitle,
            metal: metalKind === 'SILVER' ? Metal.SILVER : Metal.GOLD,
            purity: purityDisplay,
            grossWeightMg: grossMg,
            stoneWeightMg: stoneMg,
            netWeightMg: netMg,
            valuationPaise,
            currentMarketValuePaise,
            locationId: item.locationId || targetLocationId,
          },
        });
      }

      // 3. Post Cash/Bank/UPI Payout in Payment Ledger & Balanced Double-Entry GL
      const paySplits: Array<{ mode: PayMode; amountPaise: bigint }> = hasSplit
        ? [
            ...(splitCashPaise > 0n ? [{ mode: PayMode.CASH, amountPaise: splitCashPaise }] : []),
            ...(splitBankPaise > 0n ? [{ mode: PayMode.BANK, amountPaise: splitBankPaise }] : []),
            ...(splitUpiPaise > 0n ? [{ mode: PayMode.UPI, amountPaise: splitUpiPaise }] : []),
          ]
        : [
            {
              mode:
                disbursementMode === 'UPI'
                  ? PayMode.UPI
                  : disbursementMode === 'BANK'
                  ? PayMode.BANK
                  : PayMode.CASH,
              amountPaise: principalPaise,
            },
          ];

      for (const sp of paySplits) {
        await tx.payment.create({
          data: {
            businessDate: lDate,
            refType: PayRefType.GIRVI,
            refId: newLoan.loanNo,
            direction: Direction.OUT,
            flowKind: FlowKind.GIRVI_LOAN_OUT,
            mode: sp.mode,
            amountPaise: sp.amountPaise,
            createdById: user.id,
          },
        });
      }

      await GlPostingService.postJournalEntry(tx, {
        journalDate: lDate,
        refType: 'GIRVI_OPEN',
        refId: newLoan.loanNo,
        narration: `Girvi loan #${newLoan.loanNo} disbursed (${items.length} ornament(s))`,
        createdById: user.id,
        lines: [
          { accountCode: '1006', debitPaise: principalPaise, creditPaise: 0n },
          ...paySplits.map((sp) => ({
            accountCode: glAccountForPayMode(sp.mode),
            debitPaise: 0n,
            creditPaise: sp.amountPaise,
          })),
        ],
      });

      // 4. Central 5-Ledger Protocol Posting (HELD_FOR_OTHERS)
      await PostingRules.postGirviOpen(tx, {
        loanId: newLoan.id,
        businessDate: lDate,
        items: postingCollateral,
        disbursedPaise: principalPaise,
        byUserId: user.id,
      });

      await writeLog({
        module: 'GIRVI',
        entityType: 'GIRVI_LOAN',
        entityId: newLoan.id,
        action: 'GIRVI_OPENED',
        after: {
          loanNo: newLoan.loanNo,
          principalRupees: pRupees,
          cashOverLimit,
          packetSealNo: packetSealNo || null,
        },
        userId: user.id,
        tx,
      });

      return [newLoan];
    });

    await writeAuditLog({
      userId: user.id,
      action: 'CREATE_GIRVI_LOAN',
      entity: 'GirviLoan',
      entityId: loan.id,
      after: {
        loanNo: loan.loanNo,
        principalRupees: pRupees,
        itemsCount: items.length,
        cashOverLimit,
      },
    });

    return NextResponse.json({
      ok: true,
      warning: cashOverLimit
        ? `Note: Cash disbursement ₹${paiseToRupees(effectiveCashPaise).toLocaleString('en-IN')} exceeds ₹${paiseToRupees(policy.cashLimitPaise).toLocaleString('en-IN')} (Income-tax s.185/188).`
        : undefined,
      data: {
        ...loan,
        principalPaise: loan.principalPaise.toString(),
        principalRupees: pRupees,
        date: loan.date.toISOString().split('T')[0],
      },
    });
  } catch (error: any) {
    console.error('Create girvi loan error:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Failed to create girvi loan' }, { status: 500 });
  }
}
