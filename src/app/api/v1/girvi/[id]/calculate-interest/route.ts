import { todayInIndia } from '@/domain/dates';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { girviAccount } from '@/server/services/girviAccount';
import { paiseToRupees, rupeesToPaise } from '@/domain/money';
import {
  calculateGirviInterest,
  computeElapsedDuration,
  InterestMode,
  PartialMonthRule,
} from '@/domain/interest/girviInterest';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const loan = await db.girviLoan.findUnique({
      where: { id: params.id },
      include: { customer: true },
    });

    if (!loan) {
      return NextResponse.json({ ok: false, error: 'Girvi loan not found' }, { status: 404 });
    }

    const body = await req.json().catch(() => ({}));
    const asOfDate = body.asOfDate || todayInIndia();
    const interestMode: InterestMode = body.interestMode || (loan.interestMode as InterestMode) || 'COMPOUND_YEARLY';
    const partialMonthRule: PartialMonthRule =
      body.partialMonthRule || (loan.partialMonthRule as PartialMonthRule) || 'PRORATA_DAYS';
    const minMonths = body.minMonths !== undefined ? Number(body.minMonths) : loan.minMonths ?? 1;
    const gracePeriodDays =
      body.gracePeriodDays !== undefined ? Number(body.gracePeriodDays) : loan.gracePeriodDays ?? 0;

    const customAgreedInterestPaise =
      body.customAgreedInterestRupees !== undefined && body.customAgreedInterestRupees !== null
        ? rupeesToPaise(parseFloat(body.customAgreedInterestRupees) || 0)
        : null;

    const customAgreedTotalPaise =
      body.customAgreedTotalRupees !== undefined && body.customAgreedTotalRupees !== null
        ? rupeesToPaise(parseFloat(body.customAgreedTotalRupees) || 0)
        : null;

    // Dues use the dated top-ups and receipts; the plain engine only supplies durations and stages.
    const account = await girviAccount({ ...loan, partialMonthRule, minMonths, gracePeriodDays }, asOfDate, {
      interestMode: body.interestMode,
    });
    const byMode = async (mode: InterestMode) =>
      (await girviAccount({ ...loan, partialMonthRule, minMonths, gracePeriodDays }, asOfDate, { interestMode: mode }))
        .interestDuePaise;

    const result = calculateGirviInterest({
      principalPaise: loan.principalPaise,
      ratePerMonthPct: Number(loan.interestRatePerMonthPct),
      pledgeDate: loan.date,
      asOfDate,
      interestMode,
      partialMonthRule,
      minMonths,
      gracePeriodDays,
      customAgreedInterestPaise,
      customAgreedTotalPaise,
    });

    const effectiveSuggestedPaise = account.interestDuePaise;
    const effectiveSuggestedTotalPaise = account.totalPayablePaise;

    const [simple, halfYearly, yearly] = await Promise.all(
      (['SIMPLE', 'COMPOUND_HALF_YEARLY', 'COMPOUND_YEARLY'] as const).map(byMode)
    );

    return NextResponse.json({
      ok: true,
      data: {
        loanId: loan.id,
        loanNo: loan.loanNo,
        customerName: loan.customer?.name,
        principalRupees: paiseToRupees(account.principalOpenPaise),
        ratePerMonthPct: Number(loan.interestRatePerMonthPct),
        pledgeDate: loan.date.toISOString().split('T')[0],
        asOfDate: new Date(asOfDate).toISOString().split('T')[0],
        interestMode: result.interestMode,
        partialMonthRule: result.partialMonthRule,
        duration: result.duration,
        effectiveMonths: result.effectiveMonths,
        suggestedInterestRupees: paiseToRupees(effectiveSuggestedPaise),
        suggestedTotalPayableRupees: paiseToRupees(effectiveSuggestedTotalPaise),
        customInterestRupees: paiseToRupees(
          result.isCustomOverridden ? result.customInterestPaise : effectiveSuggestedPaise
        ),
        customTotalPayableRupees: paiseToRupees(
          result.isCustomOverridden ? result.customTotalPayablePaise : effectiveSuggestedTotalPaise
        ),
        isCustomOverridden: result.isCustomOverridden,
        varianceRupees: paiseToRupees(result.variancePaise),
        comparison: {
          simpleInterestRupees: paiseToRupees(simple),
          compoundHalfYearlyInterestRupees: paiseToRupees(halfYearly),
          compoundYearlyInterestRupees: paiseToRupees(yearly),
          differenceRupees: paiseToRupees(yearly - simple),
          savingsPercentage: yearly > 0n ? Math.round((Number(yearly - simple) / Number(yearly)) * 1000) / 10 : 0,
        },
        trancheBreakdown: account.tranches
          .filter((t) => t.principalOpenPaise > 0n || t.interestDuePaise > 0n)
          .map((t) => ({
            id: t.id,
            seqNo: t.seqNo,
            kind: t.kind,
            startDate: new Date(t.date).toISOString().split('T')[0],
            principalRupees: paiseToRupees(t.principalOpenPaise),
            ratePerMonthPct: t.ratePerMonthPct,
            interestMode: t.interestMode,
            elapsedText: computeElapsedDuration(t.date, asOfDate).elapsedText,
            suggestedInterestRupees: paiseToRupees(t.interestDuePaise),
          })),
        yearlyStages: result.yearlyStages?.map((stage) => ({
          yearNumber: stage.yearNumber,
          openingPrincipalRupees: paiseToRupees(stage.openingPrincipalPaise),
          interestAccruedRupees: paiseToRupees(stage.interestAccruedPaise),
          closingBalanceRupees: paiseToRupees(stage.closingBalancePaise),
        })),
      },
    });
  } catch (error: any) {
    console.error('Calculate interest error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to calculate interest' },
      { status: 500 }
    );
  }
}

export const POST = guard('OWN_WORK', handlePOST);
