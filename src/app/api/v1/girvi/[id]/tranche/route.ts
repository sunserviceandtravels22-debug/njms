import { todayInIndia } from '@/domain/dates';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { rupeesToPaise, paiseToRupees } from '@/domain/money';
import { mgToGrams } from '@/domain/weight';
import { getLiveDashboardRates } from '@/server/services/dailyRates';
import { parsePurityToPctAndPpt, calculateGirviItemValuation } from '@/domain/girvi/girviValuation';
import { findActiveVendorHolds, glAccountForPayMode } from '@/server/services/girviCompliance';
import { GlPostingService } from '@/server/services/glPosting';
import { PinGate } from '@/server/auth/pinGate';
import { writeLog } from '@/server/services/activityLog';
import { Direction, FlowKind, GirviStatus, PayMode, PayRefType } from '@prisma/client';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const {
      kind = 'TOPUP', // 'TOPUP' | 'RENEWAL'
      amountRupees = 0,
      collectedInterestRupees = 0,
      capitalizeInterest = false,
      newRatePerMonthPct,
      newInterestMode,
      newDueDate,
      paymentMode = 'CASH',
      effectiveDate,
      notes,
      ownerPin,
    } = body;

    if (!['TOPUP', 'RENEWAL'].includes(kind)) {
      return NextResponse.json({ ok: false, error: 'Tranche kind must be TOPUP or RENEWAL' }, { status: 400 });
    }

    const loan = await db.girviLoan.findUnique({
      where: { id: params.id },
      include: { items: true, customer: true },
    });
    if (!loan) return NextResponse.json({ ok: false, error: 'Girvi loan not found' }, { status: 404 });
    if (loan.status === GirviStatus.REDEEMED || loan.status === GirviStatus.FORFEITED) {
      return NextResponse.json({ ok: false, error: `Cannot modify a ${loan.status} loan` }, { status: 400 });
    }

    const txDate = effectiveDate ? new Date(effectiveDate) : new Date(todayInIndia());
    const pm = (paymentMode || 'CASH').toUpperCase();
    const payModeEnum = pm === 'UPI' ? PayMode.UPI : pm === 'BANK' ? PayMode.BANK : PayMode.CASH;
    const ratePct = newRatePerMonthPct !== undefined && newRatePerMonthPct !== ''
      ? parseFloat(newRatePerMonthPct)
      : Number(loan.interestRatePerMonthPct);

    // Live valuation check for collateral coverage
    const liveRates = await getLiveDashboardRates();
    let totalLiveValueRupees = 0;
    for (const item of loan.items.filter((it) => !it.isReleased)) {
      const metalKind = item.metal === 'SILVER' ? 'SILVER' : 'GOLD';
      const parsed = parsePurityToPctAndPpt(item.purity, metalKind);
      const val = calculateGirviItemValuation({
        metal: metalKind,
        grossWeightGrams: mgToGrams(item.grossWeightMg),
        stoneDeductionGrams: mgToGrams(item.stoneWeightMg),
        purityPct: parsed.purityPct,
        fineRateRupeesPerGram: metalKind === 'SILVER' ? liveRates.silver999PerGram : liveRates.gold24PerGram,
      });
      totalLiveValueRupees += val.fullMetalValueRupees;
    }

    const vendorHolds = await findActiveVendorHolds(loan.id);
    const amountPaise = rupeesToPaise(Math.max(0, parseFloat(amountRupees) || 0));
    const collectedInterestPaise = rupeesToPaise(Math.max(0, parseFloat(collectedInterestRupees) || 0));

    if (kind === 'TOPUP' && amountPaise <= 0n) {
      return NextResponse.json({ ok: false, error: 'Top-up amount must be greater than zero' }, { status: 400 });
    }

    const projectedPrincipalPaise =
      kind === 'TOPUP'
        ? loan.principalPaise + amountPaise
        : capitalizeInterest
        ? loan.principalPaise + amountPaise
        : loan.principalPaise;

    const projectedPrincipalRupees = paiseToRupees(projectedPrincipalPaise);
    const projectedLtvPct = totalLiveValueRupees > 0 ? (projectedPrincipalRupees / totalLiveValueRupees) * 100 : 100;

    const needsOwnerPin =
      (kind === 'TOPUP' && vendorHolds.length > 0) ||
      (kind === 'RENEWAL' && capitalizeInterest);

    let pinApprovedBy: string | undefined;
    if (needsOwnerPin) {
      const pinRes = await PinGate.authorize({
        currentUser: user as any,
        requiredTier: 'OWNER',
        pin: ownerPin,
      });
      if (!pinRes.authorized) {
        return NextResponse.json(
          {
            ok: false,
            error:
              pinRes.error ||
              'Owner PIN required when items are with Vendor or interest is capitalized.',
          },
          { status: 403 }
        );
      }
      pinApprovedBy = pinRes.authorizedByUserId;
    }

    const effectiveTrancheMode = (newInterestMode || loan.interestMode || 'COMPOUND_YEARLY').toString().toUpperCase();
    const resolvedCompounding =
      effectiveTrancheMode === 'COMPOUND_HALF_YEARLY'
        ? 'HALF_YEARLY'
        : effectiveTrancheMode === 'COMPOUND_MONTHLY'
        ? 'MONTHLY'
        : effectiveTrancheMode === 'SIMPLE'
        ? 'SIMPLE'
        : 'YEARLY';
    const resolvedInterestType = effectiveTrancheMode === 'SIMPLE' ? 'SIMPLE' : 'COMPOUND';

    const result = await db.$transaction(async (tx) => {
      const maxTranche = await tx.girviTranche.findFirst({
        where: { girviId: loan.id },
        orderBy: { seqNo: 'desc' },
      });
      const nextSeq = (maxTranche?.seqNo ?? 0) + 1;

      if (kind === 'TOPUP') {
        const tranche = await tx.girviTranche.create({
          data: {
            girviId: loan.id,
            seqNo: nextSeq,
            kind: 'TOPUP',
            principalOpenPaise: amountPaise,
            interestType: resolvedInterestType,
            ratePerMonthPct: ratePct,
            compounding: resolvedCompounding,
            startDate: txDate,
            dueDate: newDueDate ? new Date(newDueDate) : loan.dueDate,
            status: 'OPEN',
          },
        });

        await tx.girviLoan.update({
          where: { id: loan.id },
          data: {
            principalPaise: projectedPrincipalPaise,
            dueDate: newDueDate ? new Date(newDueDate) : loan.dueDate,
            notes: `${loan.notes || ''} [Top-up +₹${paiseToRupees(amountPaise)} @ ${ratePct}%/mo on ${txDate.toISOString().split('T')[0]}${notes ? `: ${notes}` : ''}]`.trim(),
          },
        });

        await tx.payment.create({
          data: {
            businessDate: txDate,
            refType: PayRefType.GIRVI,
            refId: loan.loanNo,
            direction: Direction.OUT,
            flowKind: FlowKind.GIRVI_LOAN_OUT,
            mode: payModeEnum,
            amountPaise,
            createdById: user.id,
          },
        });

        await GlPostingService.postJournalEntry(tx, {
          journalDate: txDate,
          refType: 'GIRVI_TOPUP',
          refId: `${loan.loanNo}-T${nextSeq}`,
          narration: `Girvi top-up #${loan.loanNo} (+₹${paiseToRupees(amountPaise)})`,
          createdById: user.id,
          lines: [
            { accountCode: '1006', debitPaise: amountPaise, creditPaise: 0n },
            { accountCode: glAccountForPayMode(payModeEnum), debitPaise: 0n, creditPaise: amountPaise },
          ],
        });

        await writeLog({
          module: 'GIRVI',
          entityType: 'GIRVI_LOAN',
          entityId: loan.id,
          action: 'GIRVI_TOPUP',
          pinUsedBy: pinApprovedBy,
          after: {
            loanNo: loan.loanNo,
            topupRupees: paiseToRupees(amountPaise),
            newPrincipalRupees: projectedPrincipalRupees,
            projectedLtvPct: Math.round(projectedLtvPct * 10) / 10,
          },
          userId: user.id,
          tx,
        });

        return {
          tranche,
          previousPrincipalRupees: paiseToRupees(loan.principalPaise),
          topupRupees: paiseToRupees(amountPaise),
          newPrincipalRupees: projectedPrincipalRupees,
          ratePerMonthPct: ratePct,
          interestMode: effectiveTrancheMode,
        };
      } else {
        // RENEWAL
        await tx.girviTranche.updateMany({
          where: { girviId: loan.id, status: 'OPEN' },
          data: { status: 'CLOSED', closedAt: txDate },
        });

        const tranche = await tx.girviTranche.create({
          data: {
            girviId: loan.id,
            seqNo: nextSeq,
            kind: 'RENEWAL',
            principalOpenPaise: projectedPrincipalPaise,
            interestType: resolvedInterestType,
            ratePerMonthPct: ratePct,
            compounding: resolvedCompounding,
            startDate: txDate,
            dueDate: newDueDate ? new Date(newDueDate) : loan.dueDate,
            status: 'OPEN',
          },
        });

        await tx.girviLoan.update({
          where: { id: loan.id },
          data: {
            principalPaise: projectedPrincipalPaise,
            interestRatePerMonthPct: ratePct,
            date: txDate,
            dueDate: newDueDate ? new Date(newDueDate) : loan.dueDate,
            status: GirviStatus.ACTIVE,
            notes: `${loan.notes || ''} [Renewed on ${txDate.toISOString().split('T')[0]}${notes ? `: ${notes}` : ''}]`.trim(),
          },
        });

        if (collectedInterestPaise > 0n) {
          const pay = await tx.payment.create({
            data: {
              businessDate: txDate,
              refType: PayRefType.GIRVI,
              refId: loan.loanNo,
              direction: Direction.IN,
              flowKind: FlowKind.GIRVI_INTEREST_IN,
              mode: payModeEnum,
              amountPaise: collectedInterestPaise,
              createdById: user.id,
            },
          });
          await tx.girviInterestLedger.create({
            data: {
              girviId: loan.id,
              periodStart: loan.date,
              periodEnd: txDate,
              openingPrincipalPaise: loan.principalPaise,
              interestMode: loan.interestMode,
              ratePerMonthPct: loan.interestRatePerMonthPct,
              accruedInterestPaise: collectedInterestPaise,
              paidInterestPaise: collectedInterestPaise,
              closingPrincipalPaise: projectedPrincipalPaise,
              paymentId: pay.id,
            },
          });
          await GlPostingService.postJournalEntry(tx, {
            journalDate: txDate,
            refType: 'GIRVI_RENEWAL_INT',
            refId: `${loan.loanNo}-R${nextSeq}`,
            narration: `Girvi renewal interest #${loan.loanNo} (₹${paiseToRupees(collectedInterestPaise)})`,
            createdById: user.id,
            lines: [
              { accountCode: glAccountForPayMode(payModeEnum), debitPaise: collectedInterestPaise, creditPaise: 0n },
              { accountCode: '3003', debitPaise: 0n, creditPaise: collectedInterestPaise },
            ],
          });
        }

        if (capitalizeInterest && amountPaise > 0n) {
          await GlPostingService.postJournalEntry(tx, {
            journalDate: txDate,
            refType: 'GIRVI_RENEWAL_CAP',
            refId: `${loan.loanNo}-RC${nextSeq}`,
            narration: `Girvi renewal capitalized interest #${loan.loanNo} (₹${paiseToRupees(amountPaise)})`,
            createdById: user.id,
            lines: [
              { accountCode: '1006', debitPaise: amountPaise, creditPaise: 0n },
              { accountCode: '3003', debitPaise: 0n, creditPaise: amountPaise },
            ],
          });
        }

        await writeLog({
          module: 'GIRVI',
          entityType: 'GIRVI_LOAN',
          entityId: loan.id,
          action: 'GIRVI_RENEWED',
          pinUsedBy: pinApprovedBy,
          after: {
            loanNo: loan.loanNo,
            newPrincipalRupees: projectedPrincipalRupees,
            collectedInterestRupees: paiseToRupees(collectedInterestPaise),
            capitalizedRupees: capitalizeInterest ? paiseToRupees(amountPaise) : 0,
            newRatePerMonthPct: ratePct,
          },
          userId: user.id,
          tx,
        });

        return { tranche, newPrincipalRupees: projectedPrincipalRupees };
      }
    });

    return NextResponse.json({
      ok: true,
      message:
        kind === 'TOPUP'
          ? `Top-up recorded! New principal: ₹${result.newPrincipalRupees.toLocaleString('en-IN')}`
          : `Girvi contract renewed cleanly! Principal: ₹${result.newPrincipalRupees.toLocaleString('en-IN')}`,
      data: result,
    });
  } catch (error: any) {
    console.error('Girvi tranche error:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Failed to update tranche' }, { status: 500 });
  }
}

export const POST = guard('GIRVI_CREATE', handlePOST, { once: true });
