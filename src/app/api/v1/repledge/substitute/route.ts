import { todayInIndia } from '@/domain/dates';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { writeAuditLog } from '@/server/audit';
import { db } from '@/server/db';
import { safeJsonResponse } from '@/lib/json';
import {
  RepledgeStatus,
  RepledgeEventType,
  Direction,
  FlowKind,
  PayMode,
  PayRefType,
  LocationType,
  InterestType,
  RatePeriod,
  Compounding,
  Metal,
} from '@prisma/client';
import { guard } from '@/server/guard';
import { postEntry } from '@/server/services/accounting';
import { glAccountForPayMode } from '@/server/services/girviCompliance';
import { dayNumber } from '@/server/services/numbers';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const {
      financierVendorId,
      releasedGirviId,
      releasedRepledgeLoanId,
      financierPayoffPaise = 0,
      substitutedGirviId,
      newSanctionPaise = 0,
      newInterestRateBp = 150,
      newInterestType = 'SIMPLE',
      newCompounding = 'MONTHLY',
      fundAccountId,
      paymentMode = 'BANK',
      substitutionDate,
      notes,
    } = body;

    if (!financierVendorId) {
      return NextResponse.json({ ok: false, error: 'Financier vendor is required' }, { status: 400 });
    }
    if (!releasedGirviId || !releasedRepledgeLoanId) {
      return NextResponse.json({ ok: false, error: 'Released Girvi loan and Repledge contract are required' }, { status: 400 });
    }
    if (!substitutedGirviId) {
      return NextResponse.json({ ok: false, error: 'Substituted Girvi loan is required' }, { status: 400 });
    }

    const payoffPaise = BigInt(financierPayoffPaise || 0);
    const sanctionPaise = BigInt(newSanctionPaise || 0);

    // 1. Fetch released contract and girvi
    const releasedLoan = await db.repledgeLoan.findUnique({
      where: { id: releasedRepledgeLoanId },
      include: {
        links: true,
      },
    });

    if (!releasedLoan) {
      return NextResponse.json({ ok: false, error: 'Repledge contract to release not found' }, { status: 404 });
    }

    const linkToRelease = releasedLoan.links.find((l) => l.girviId === releasedGirviId);
    if (!linkToRelease) {
      return NextResponse.json(
        { ok: false, error: 'Released Girvi loan is not associated with this repledge contract' },
        { status: 400 }
      );
    }

    // 2. Fetch substituted girvi
    const substitutedGirvi = await db.girviLoan.findUnique({
      where: { id: substitutedGirviId },
      include: {
        items: true,
        customer: true,
      },
    });

    if (!substitutedGirvi) {
      return NextResponse.json({ ok: false, error: 'Substituted Girvi loan not found' }, { status: 404 });
    }

    if (!['ACTIVE', 'PARTIAL', 'OVERDUE'].includes(substitutedGirvi.status)) {
      return NextResponse.json(
        { ok: false, error: `Only open girvi can go to a vendor. ${substitutedGirvi.loanNo} is ${substitutedGirvi.status.toLowerCase()}.` },
        { status: 409 },
      );
    }

    // Check if substituted girvi is already repledged
    const existingRepledgeLink = await db.repledgeLink.findFirst({
      where: {
        girviId: substitutedGirviId,
        status: { in: ['PLANNED', 'SENT', 'ACTIVE'] },
        loan: { status: { not: RepledgeStatus.CLOSED } },
      },
    });

    if (existingRepledgeLink) {
      return NextResponse.json(
        { ok: false, error: `Substituted Girvi loan ${substitutedGirvi.loanNo} is already actively repledged elsewhere` },
        { status: 400 }
      );
    }

    // 3. Locate shop vault storage
    const vaultLoc = await db.storageLocation.findFirst({
      where: { type: LocationType.VAULT },
    });
    const vendorLoc = await db.storageLocation.findFirst({
      where: { type: LocationType.VENDOR },
    });

    const subDate = substitutionDate ? new Date(substitutionDate) : new Date(todayInIndia());

    // 4. Calculate cash variance: sanction - payoff
    // If sanction > payoff: Financier pays Jeweller (IN)
    // If payoff > sanction: Jeweller pays Financier (OUT)
    const netVariancePaise = sanctionPaise - payoffPaise;
    const varianceDirection = netVariancePaise >= 0n ? 'IN' : 'OUT';
    const varianceAbsPaise = netVariancePaise >= 0n ? netVariancePaise : -netVariancePaise;

    // 5. Atomic database transaction
    const txResult = await db.$transaction(async (tx) => {
      // Step A: Mark released link as RETURNED
      await tx.repledgeLink.update({
        where: { id: linkToRelease.id },
        data: {
          status: 'RETURNED',
          returnedOn: subDate,
        },
      });

      // Move items of released girvi back to vault
      if (vaultLoc) {
        await tx.girviItem.updateMany({
          where: { girviLoanId: releasedGirviId },
          data: { locationId: vaultLoc.id },
        });
      }

      // Check remaining active links in released contract
      const remainingActiveLinks = releasedLoan.links.filter(
        (l) => l.id !== linkToRelease.id && l.status !== 'RETURNED'
      );

      const isOldContractFullyReleased = remainingActiveLinks.length === 0;
      await tx.repledgeLoan.update({
        where: { id: releasedRepledgeLoanId },
        data: {
          status: isOldContractFullyReleased ? RepledgeStatus.CLOSED : RepledgeStatus.PARTIAL,
          closedAt: isOldContractFullyReleased ? subDate : undefined,
        },
      });

      // Step B: Record substitution event on released loan
      await tx.repledgeEvent.create({
        data: {
          loanId: releasedRepledgeLoanId,
          type: RepledgeEventType.SUBSTITUTION,
          amountPaise: payoffPaise,
          date: subDate,
          note: `Gahna Badli: Girvi ${releasedGirviId} released in exchange for Girvi ${substitutedGirvi.loanNo}. Payoff: ₹${(Number(payoffPaise) / 100).toLocaleString('en-IN')}`,
          byUserId: user.id,
        },
      });

      // Step C: Create new RepledgeLoan for substituted packet
      const datePrefix = subDate.toISOString().slice(2, 10).replace(/-/g, '');
      const newLoanNo = await dayNumber(tx, 'RPL', 'vendor_loan', subDate);

      // Aggregate metal & weights from substituted items
      let totalNetMg = 0;
      let totalFineMg = 0;
      let totalValuationPaise = 0n;
      const subItemIds: string[] = [];

      for (const it of substitutedGirvi.items) {
        subItemIds.push(it.id);
        const netMg = it.netWeightMg;
        totalNetMg += netMg;
        const purityPpt = it.purity.includes('18') ? 750 : it.purity.includes('24') ? 1000 : 916;
        totalFineMg += Math.round(netMg * (purityPpt / 1000));
        totalValuationPaise += it.valuationPaise;
      }

      const metalEnum = substitutedGirvi.items[0]?.metal === 'SILVER' ? Metal.SILVER : Metal.GOLD;

      const newRepledgeLoan = await tx.repledgeLoan.create({
        data: {
          loanNo: newLoanNo,
          vendorId: financierVendorId,
          date: subDate,
          principalPaise: sanctionPaise,
          metal: metalEnum,
          offeredTotalPaise: sanctionPaise,
          receivedPaise: sanctionPaise,
          interestType: newInterestType === 'COMPOUND' ? InterestType.COMPOUND : InterestType.SIMPLE,
          rateBp: newInterestRateBp,
          ratePeriod: RatePeriod.MONTH,
          compounding: newInterestType === 'COMPOUND' ? (newCompounding as Compounding) : null,
          status: RepledgeStatus.ACTIVE,
          createdById: user.id,
          notes: notes || `Gahna Badli Substitution: Substituted against released loan ${releasedLoan.loanNo}`,
          links: {
            create: {
              girviId: substitutedGirviId,
              itemIds: subItemIds,
              weightNetMg: totalNetMg,
              weightFineMg: totalFineMg,
              valuePaise: totalValuationPaise,
              offeredPaise: sanctionPaise,
              allocatedPrincipalPaise: sanctionPaise,
              allocationBasis: 'VALUE',
              sentOn: subDate,
              status: 'SENT',
            },
          },
        },
        include: {
          links: true,
        },
      });

      // Move substituted items to vendor location (if exists)
      if (vendorLoc) {
        await tx.girviItem.updateMany({
          where: { girviLoanId: substitutedGirviId },
          data: { locationId: vendorLoc.id },
        });
      }

      // Record substitution event on new loan
      await tx.repledgeEvent.create({
        data: {
          loanId: newRepledgeLoan.id,
          type: RepledgeEventType.SUBSTITUTION,
          amountPaise: sanctionPaise,
          date: subDate,
          note: `Gahna Badli: Opened via substitution of Girvi ${substitutedGirvi.loanNo}. New Sanction: ₹${(Number(sanctionPaise) / 100).toLocaleString('en-IN')}`,
          byUserId: user.id,
        },
      });

      // Step D: Record cash variance payment if non-zero
      let variancePayment = null;
      if (varianceAbsPaise > 0n) {
        const isSurplusIn = varianceDirection === 'IN';
        variancePayment = await tx.payment.create({
          data: {
            businessDate: subDate,
            refType: PayRefType.REPLEDGE,
            refId: newRepledgeLoan.id,
            direction: isSurplusIn ? Direction.IN : Direction.OUT,
            flowKind: isSurplusIn ? FlowKind.REPLEDGE_LOAN_IN : FlowKind.REPLEDGE_PRINCIPAL_OUT,
            mode: (paymentMode as PayMode) || PayMode.BANK,
            fundAccountId: fundAccountId || null,
            amountPaise: varianceAbsPaise,
            createdById: user.id,
          },
        });
        const money = glAccountForPayMode(paymentMode);
        await postEntry(tx, {
          date: subDate,
          refType: 'REPLEDGE_SWAP',
          refId: newRepledgeLoan.id,
          narration: 'Vendor packet swap: net difference',
          userId: user.id,
          lines: [
            { accountCode: isSurplusIn ? money : '2005', debitPaise: varianceAbsPaise, creditPaise: 0n },
            { accountCode: isSurplusIn ? '2005' : money, debitPaise: 0n, creditPaise: varianceAbsPaise },
          ],
        });
      }

      return {
        releasedLoanId: releasedRepledgeLoanId,
        newRepledgeLoan,
        isOldContractFullyReleased,
        varianceDirection,
        varianceAbsPaise,
        variancePaymentId: variancePayment?.id || null,
      };
    });

    await writeAuditLog({
      userId: user.id,
      action: 'GAHNA_BADLI_SUBSTITUTION',
      entity: 'RepledgeLoan',
      entityId: txResult.newRepledgeLoan.id,
      after: {
        releasedRepledgeLoanId,
        releasedGirviId,
        substitutedGirviId,
        newLoanNo: txResult.newRepledgeLoan.loanNo,
        payoffPaise: payoffPaise.toString(),
        sanctionPaise: sanctionPaise.toString(),
        netVariancePaise: netVariancePaise.toString(),
        varianceDirection,
      },
    });

    return safeJsonResponse({
      ok: true,
      message: `Gahna Badli successful. New contract ${txResult.newRepledgeLoan.loanNo} established.`,
      data: txResult,
    });
  } catch (error: any) {
    console.error('Repledge substitution error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to execute Gahna Badli substitution' },
      { status: 500 }
    );
  }
}

export const POST = guard('REPLEDGE_MANAGE', handlePOST, { once: true });
