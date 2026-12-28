import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { paiseToRupees, rupeesToPaise } from '@/domain/money';
import {
  calculateGirviInterest,
  calculateMultiTrancheGirviInterest,
  compareSimpleVsCompound,
  InterestMode,
  PartialMonthRule,
} from '@/domain/interest/girviInterest';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const [loan, rawOpenTranches] = await Promise.all([
      db.girviLoan.findUnique({
        where: { id: params.id },
        include: {
          customer: true,
        },
      }),
      db.girviTranche.findMany({
        where: { girviId: params.id, status: 'OPEN' },
        orderBy: { seqNo: 'asc' },
      }),
    ]);

    if (!loan) {
      return NextResponse.json({ ok: false, error: 'Girvi loan not found' }, { status: 404 });
    }

    const body = await req.json().catch(() => ({}));
    const asOfDate = body.asOfDate || new Date();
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

    // Run Sarafa mathematical engine (supports multi-tranche top-up loans cleanly)
    const openTranches = rawOpenTranches.filter((t) => t.principalOpenPaise > 0n);
    const resolveTrancheMode = (t: any): InterestMode => {
      if (body.interestMode) return interestMode;
      if (t.interestType === 'SIMPLE' || t.compounding === 'SIMPLE') return 'SIMPLE';
      if (t.compounding === 'HALF_YEARLY') return 'COMPOUND_HALF_YEARLY';
      if (t.compounding === 'MONTHLY') return 'COMPOUND_MONTHLY';
      return 'COMPOUND_YEARLY';
    };

    const multiResult =
      openTranches.length > 0
        ? calculateMultiTrancheGirviInterest({
            tranches: openTranches.map((t) => ({
              id: t.id,
              seqNo: t.seqNo,
              kind: t.kind,
              principalOpenPaise: t.principalOpenPaise,
              ratePerMonthPct: Number(t.ratePerMonthPct),
              startDate: t.startDate,
              interestMode: resolveTrancheMode(t),
            })),
            asOfDate,
            partialMonthRule,
            minMonths,
            gracePeriodDays,
          })
        : null;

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

    const effectiveSuggestedPaise = multiResult
      ? multiResult.totalSuggestedInterestPaise
      : result.suggestedInterestPaise;
    const effectiveSuggestedTotalPaise = loan.principalPaise + effectiveSuggestedPaise;

    // Run side-by-side comparison for counter-negotiation
    const comparison = compareSimpleVsCompound({
      principalPaise: loan.principalPaise,
      ratePerMonthPct: Number(loan.interestRatePerMonthPct),
      pledgeDate: loan.date,
      asOfDate,
      partialMonthRule,
      minMonths,
      gracePeriodDays,
    });

    return NextResponse.json({
      ok: true,
      data: {
        loanId: loan.id,
        loanNo: loan.loanNo,
        customerName: loan.customer?.name,
        principalRupees: paiseToRupees(loan.principalPaise),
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
          simpleInterestRupees: paiseToRupees(comparison.simple.suggestedInterestPaise),
          compoundHalfYearlyInterestRupees: paiseToRupees(comparison.compoundHalfYearly.suggestedInterestPaise),
          compoundYearlyInterestRupees: paiseToRupees(comparison.compoundYearly.suggestedInterestPaise),
          differenceRupees: paiseToRupees(comparison.differencePaise),
          savingsPercentage: comparison.savingsPercentage,
        },
        trancheBreakdown: multiResult
          ? multiResult.tranches.map((t) => ({
              id: t.id,
              seqNo: t.seqNo,
              kind: t.kind,
              startDate: t.startDate,
              principalRupees: paiseToRupees(t.principalOpenPaise),
              ratePerMonthPct: t.ratePerMonthPct,
              interestMode: t.interestMode,
              elapsedText: t.elapsedText,
              suggestedInterestRupees: paiseToRupees(t.suggestedInterestPaise),
            }))
          : [],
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
