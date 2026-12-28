import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { writeAuditLog } from '@/server/audit';
import { db } from '@/server/db';
import { Metal, GirviStatus } from '@prisma/client';
import { rupeesToPaise, paiseToRupees } from '@/domain/money';
import { gramsToMg, mgToGrams } from '@/domain/weight';
import {
  calculateGirviInterest,
  calculateMultiTrancheGirviInterest,
  compareSimpleVsCompound,
  InterestMode,
} from '@/domain/interest/girviInterest';
import { getLiveDashboardRates } from '@/server/services/dailyRates';
import {
  parsePurityToPctAndPpt,
  calculateGirviItemValuation,
  computeGirviDualLtvMeters,
} from '@/domain/girvi/girviValuation';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const loan = await db.girviLoan.findUnique({
      where: { id: params.id },
      include: {
        customer: true,
        items: {
          include: { location: true },
        },
      },
    });

    if (!loan) {
      return NextResponse.json({ ok: false, error: 'Girvi loan not found' }, { status: 404 });
    }

    // Fetch payments associated with this loan
    const payments = await db.payment.findMany({
      where: { refType: 'GIRVI', refId: { in: [loan.id, loan.loanNo] } },
      orderBy: { createdAt: 'desc' },
    });

    // Fetch tranches, notices, interest ledger & repledges associated with this loan
    const [tranches, notices, interestLedger, printCount] = await Promise.all([
      db.girviTranche.findMany({ where: { girviId: loan.id }, orderBy: { seqNo: 'asc' } }),
      db.girviNotice.findMany({ where: { loanId: loan.id }, orderBy: { sentDate: 'asc' } }),
      db.girviInterestLedger.findMany({ where: { girviId: loan.id }, orderBy: { createdAt: 'desc' } }),
      db.activityLog.count({
        where: { entityType: 'GIRVI_LOAN', entityId: loan.id, action: { startsWith: 'PRINT_' } },
      }),
    ]);

    const repledgeLinks = await db.repledgeLink.findMany({
      where: { girviId: loan.id },
      include: { loan: true },
    });

    const liveRates = await getLiveDashboardRates();

    let totalGrossMg = 0;
    let totalNetMg = 0;
    let totalValuationPaise = BigInt(0);
    let totalLiveValuationRupees = 0;
    let totalBenchmarkValuationRupees = 0;
    let totalPureGoldGrams = 0;
    let totalPureSilverGrams = 0;

    const itemsFormatted = loan.items.map((i) => {
      totalGrossMg += i.grossWeightMg;
      totalNetMg += i.netWeightMg;
      totalValuationPaise += i.valuationPaise;

      const metalKind = i.metal === 'SILVER' ? 'SILVER' : 'GOLD';
      const parsedPurity = parsePurityToPctAndPpt(i.purity, metalKind);
      const ratePerGram = metalKind === 'SILVER' ? liveRates.silver999PerGram : liveRates.gold24PerGram;
      const benchRatePerGram =
        metalKind === 'SILVER' ? liveRates.girviBenchmarkSilverPerGram : liveRates.girviBenchmarkGoldPerGram;

      const liveCalc = calculateGirviItemValuation({
        metal: metalKind,
        grossWeightGrams: mgToGrams(i.grossWeightMg),
        stoneDeductionGrams: mgToGrams(i.stoneWeightMg),
        purityPct: parsedPurity.purityPct,
        fineRateRupeesPerGram: ratePerGram,
        securityDeductionPct: 35,
      });

      const benchCalc = calculateGirviItemValuation({
        metal: metalKind,
        grossWeightGrams: mgToGrams(i.grossWeightMg),
        stoneDeductionGrams: mgToGrams(i.stoneWeightMg),
        purityPct: parsedPurity.purityPct,
        fineRateRupeesPerGram: benchRatePerGram,
        securityDeductionPct: 35,
      });

      totalLiveValuationRupees += liveCalc.fullMetalValueRupees;
      totalBenchmarkValuationRupees += benchCalc.fullMetalValueRupees;
      if (metalKind === 'SILVER') {
        totalPureSilverGrams += liveCalc.actualPureMetalGrams;
      } else {
        totalPureGoldGrams += liveCalc.actualPureMetalGrams;
      }

      return {
        id: i.id,
        ornamentType: i.ornamentType,
        metal: i.metal,
        purity: i.purity,
        purityPct: parsedPurity.purityPct,
        impurityDeductionPct: parsedPurity.minusPct,
        fineWeightGrams: liveCalc.actualPureMetalGrams,
        rateRupeesPerGram: ratePerGram,
        grossWeightGrams: mgToGrams(i.grossWeightMg),
        stoneWeightGrams: mgToGrams(i.stoneWeightMg),
        netWeightGrams: mgToGrams(i.netWeightMg),
        valuationRupees: paiseToRupees(i.valuationPaise),
        liveValuationRupees: liveCalc.fullMetalValueRupees,
        benchmarkValuationRupees: benchCalc.fullMetalValueRupees,
        loanAt35SecurityRupees: liveCalc.loanAt35SecurityRupees,
        loanAt50SecurityRupees: liveCalc.loanAt50SecurityRupees,
        isReleased: i.isReleased,
        locationId: i.locationId,
        locationName: i.location?.name || 'Main Vault',
      };
    });

    // Resolve tranche-aware Sarafa Girvi interest calculation
    const { searchParams } = new URL(req.url);
    const asOfDateParam = searchParams.get('asOfDate') || new Date().toISOString().split('T')[0];
    const interestModeParam =
      (searchParams.get('interestMode') as InterestMode) ||
      (loan.interestMode as InterestMode) ||
      'COMPOUND_YEARLY';

    const resolveTrancheMode = (t: any): InterestMode => {
      if (t.interestType === 'SIMPLE' || t.compounding === 'SIMPLE') return 'SIMPLE';
      if (t.compounding === 'HALF_YEARLY') return 'COMPOUND_HALF_YEARLY';
      if (t.compounding === 'MONTHLY') return 'COMPOUND_MONTHLY';
      return 'COMPOUND_YEARLY';
    };

    const openTranches = tranches.filter((t) => t.status === 'OPEN' && t.principalOpenPaise > 0n);
    const hasMultiTranches = openTranches.length > 0;

    const multiTrancheResult = hasMultiTranches
      ? calculateMultiTrancheGirviInterest({
          tranches: openTranches.map((t) => ({
            id: t.id,
            seqNo: t.seqNo,
            kind: t.kind,
            principalOpenPaise: t.principalOpenPaise,
            ratePerMonthPct: Number(t.ratePerMonthPct),
            startDate: t.startDate,
            interestMode: searchParams.get('interestMode') ? interestModeParam : resolveTrancheMode(t),
          })),
          asOfDate: asOfDateParam,
          partialMonthRule: (loan.partialMonthRule as any) || 'PRORATA_DAYS',
          minMonths: loan.minMonths ?? 1,
          gracePeriodDays: loan.gracePeriodDays ?? 0,
        })
      : null;

    const interestResult = calculateGirviInterest({
      principalPaise: loan.principalPaise,
      ratePerMonthPct: Number(loan.interestRatePerMonthPct),
      pledgeDate: loan.date,
      asOfDate: asOfDateParam,
      interestMode: interestModeParam,
      partialMonthRule: (loan.partialMonthRule as any) || 'PRORATA_DAYS',
      minMonths: loan.minMonths ?? 1,
      gracePeriodDays: loan.gracePeriodDays ?? 0,
    });

    const comparison = compareSimpleVsCompound({
      principalPaise: loan.principalPaise,
      ratePerMonthPct: Number(loan.interestRatePerMonthPct),
      pledgeDate: loan.date,
      asOfDate: asOfDateParam,
    });

    const principalRupees = paiseToRupees(loan.principalPaise);
    const monthlyRate = Number(loan.interestRatePerMonthPct);
    const estimatedInterestRupees = multiTrancheResult
      ? paiseToRupees(multiTrancheResult.totalSuggestedInterestPaise)
      : paiseToRupees(interestResult.suggestedInterestPaise);
    const totalPayableRupees = principalRupees + estimatedInterestRupees;

    const dualLtvMeters = computeGirviDualLtvMeters({
      principalRupees,
      actualMetalValueRupees: totalLiveValuationRupees,
      benchmarkMetalValueRupees: totalBenchmarkValuationRupees,
      securityDeductionPct: 35,
    });

    return NextResponse.json({
      ok: true,
      data: {
        id: loan.id,
        loanNo: loan.loanNo,
        date: loan.date.toISOString().split('T')[0],
        dueDate: loan.dueDate ? loan.dueDate.toISOString().split('T')[0] : null,
        principalRupees,
        principalPaise: loan.principalPaise.toString(),
        interestRatePerMonthPct: monthlyRate,
        status: loan.status,
        notes: loan.notes || '',
        customer: loan.customer ? {
          id: loan.customer.id,
          name: loan.customer.name,
          nameHindi: loan.customer.nameHindi,
          phone: loan.customer.phone,
          altPhone: loan.customer.altPhone,
          relationType: loan.customer.relationType,
          relationName: loan.customer.relationName,
          address: loan.customer.address,
          city: loan.customer.city,
          photoUrl: loan.customer.photoUrl,
          identityDocType: loan.customer.identityDocType,
          identityDocNumber: loan.customer.identityDocNumber,
        } : null,
        items: itemsFormatted,
        totalGrossWeightGrams: mgToGrams(totalGrossMg),
        totalNetWeightGrams: mgToGrams(totalNetMg),
        totalPureGoldGrams: Math.round(totalPureGoldGrams * 1000) / 1000,
        totalPureSilverGrams: Math.round(totalPureSilverGrams * 1000) / 1000,
        totalValuationRupees: paiseToRupees(totalValuationPaise),
        totalLiveValuationRupees,
        totalBenchmarkValuationRupees,
        loanAt35SecurityRupees: Math.round(totalBenchmarkValuationRupees * 0.65),
        loanAt25SecurityRupees: Math.round(totalLiveValuationRupees * 0.75),
        loanAt50SecurityRupees: Math.round(totalLiveValuationRupees * 0.5),
        dualLtvMeters,
        ltvPct: dualLtvMeters.actualLtvPct,
        liveRates,
        estimatedInterestRupees,
        totalPayableRupees,
        asOfDate: asOfDateParam,
        interestMode: interestResult.interestMode,
        effectiveMonths: interestResult.effectiveMonths,
        duration: interestResult.duration,
        comparison: {
          simpleInterestRupees: paiseToRupees(comparison.simple.suggestedInterestPaise),
          compoundHalfYearlyInterestRupees: paiseToRupees(comparison.compoundHalfYearly.suggestedInterestPaise),
          compoundYearlyInterestRupees: paiseToRupees(comparison.compoundYearly.suggestedInterestPaise),
          differenceRupees: paiseToRupees(comparison.differencePaise),
          savingsPercentage: comparison.savingsPercentage,
        },
        trancheInterestBreakdown: multiTrancheResult
          ? multiTrancheResult.tranches.map((t) => ({
              id: t.id,
              seqNo: t.seqNo,
              kind: t.kind,
              startDate: t.startDate,
              principalRupees: paiseToRupees(t.principalOpenPaise),
              ratePerMonthPct: t.ratePerMonthPct,
              interestMode: t.interestMode,
              effectiveMonths: t.effectiveMonths,
              totalDays: t.totalDays,
              elapsedText: t.elapsedText,
              suggestedInterestRupees: paiseToRupees(t.suggestedInterestPaise),
              totalDueRupees: paiseToRupees(t.totalDuePaise),
            }))
          : [],
        isRepledged: repledgeLinks.some(
          (rl) => rl.returnedOn === null && ['PLANNED', 'ACTIVE', 'PARTIAL'].includes(rl.loan.status)
        ),
        repledgeInfo: repledgeLinks.map((rl) => ({
          repledgeLoanId: rl.loan.id,
          repledgeLoanNo: rl.loan.loanNo,
          vendorId: rl.loan.vendorId,
          status: rl.loan.status,
          recallStatus: rl.recallStatus,
          isReturned: rl.returnedOn !== null,
        })),
        tranches: tranches.map((t) => ({
          id: t.id,
          seqNo: t.seqNo,
          kind: t.kind,
          principalRupees: paiseToRupees(t.principalOpenPaise),
          ratePerMonthPct: Number(t.ratePerMonthPct),
          interestType: t.interestType,
          startDate: t.startDate.toISOString().split('T')[0],
          dueDate: t.dueDate ? t.dueDate.toISOString().split('T')[0] : null,
          status: t.status,
        })),
        notices: notices.map((n) => ({
          id: n.id,
          noticeType: n.noticeType,
          sentDate: n.sentDate.toISOString().split('T')[0],
          trackingNo: n.trackingNo,
          slaBreachDate: n.slaBreachDate ? n.slaBreachDate.toISOString().split('T')[0] : null,
        })),
        waivers: interestLedger
          .filter((w) => w.waivedInterestPaise > 0n)
          .map((w) => ({
            id: w.id,
            waivedRupees: paiseToRupees(w.waivedInterestPaise),
            reason: w.waivedReason,
            at: w.createdAt.toISOString(),
          })),
        printCount,
        payments: payments.map((p) => ({
          id: p.id,
          direction: p.direction,
          mode: p.mode,
          amountRupees: paiseToRupees(p.amountPaise),
          flowKind: p.flowKind,
          createdAt: p.createdAt.toISOString(),
        })),
      },
    });
  } catch (error: any) {
    console.error('Fetch girvi loan detail error:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Failed to fetch girvi loan' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const existing = await db.girviLoan.findUnique({
      where: { id: params.id },
      include: { items: true, customer: true },
    });

    if (!existing) {
      return NextResponse.json({ ok: false, error: 'Girvi loan not found' }, { status: 404 });
    }

    const body = await req.json();
    const {
      principalRupees,
      interestRatePerMonthPct,
      loanDate,
      dueDate,
      status,
      notes,
      items,
      customer,
    } = body;

    const [updatedLoan] = await db.$transaction(async (tx) => {
      // 1. Update loan metadata
      const loan = await tx.girviLoan.update({
        where: { id: params.id },
        data: {
          principalPaise: principalRupees !== undefined ? rupeesToPaise(parseFloat(principalRupees) || 0) : existing.principalPaise,
          interestRatePerMonthPct: interestRatePerMonthPct !== undefined ? parseFloat(interestRatePerMonthPct) : existing.interestRatePerMonthPct,
          date: loanDate ? new Date(loanDate) : existing.date,
          dueDate: dueDate ? new Date(dueDate) : existing.dueDate,
          status: status ? (status as GirviStatus) : existing.status,
          notes: notes !== undefined ? notes?.trim() : existing.notes,
        },
      });

      // 2. If items were passed, update ornament items
      if (items && Array.isArray(items)) {
        for (const itm of items) {
          if (itm.id) {
            const grossMg = itm.grossWeightGrams ? gramsToMg(parseFloat(itm.grossWeightGrams)) : undefined;
            const stoneMg = itm.stoneWeightGrams !== undefined ? gramsToMg(parseFloat(itm.stoneWeightGrams) || 0) : undefined;
            const netMg = (grossMg !== undefined && stoneMg !== undefined) ? Math.max(0, grossMg - stoneMg) : undefined;

            await tx.girviItem.update({
              where: { id: itm.id },
              data: {
                ornamentType: itm.ornamentType?.trim() || undefined,
                metal: itm.metal ? (itm.metal as Metal) : undefined,
                purity: itm.purity || undefined,
                grossWeightMg: grossMg,
                stoneWeightMg: stoneMg,
                netWeightMg: netMg,
                valuationPaise: itm.valuationRupees ? rupeesToPaise(parseFloat(itm.valuationRupees)) : undefined,
                locationId: itm.locationId || undefined,
              },
            });
          }
        }
      }

      // 3. If customer KYC updates passed, update customer
      if (customer && existing.customerId) {
        await tx.customer.update({
          where: { id: existing.customerId },
          data: {
            name: customer.name?.trim() || undefined,
            nameHindi: customer.nameHindi?.trim() || undefined,
            phone: customer.phone?.trim() || undefined,
            altPhone: customer.altPhone?.trim() || undefined,
            relationType: customer.relationType || undefined,
            relationName: customer.relationName?.trim() || undefined,
            address: customer.address?.trim() || undefined,
            city: customer.city?.trim() || undefined,
            identityDocType: customer.identityDocType?.trim() || undefined,
            identityDocNumber: customer.identityDocNumber?.trim() || undefined,
          },
        });
      }

      return [loan];
    });

    await writeAuditLog({
      userId: user.id,
      action: 'UPDATE_GIRVI_LOAN',
      entity: 'GirviLoan',
      entityId: updatedLoan.id,
      before: existing,
      after: body,
    });

    return NextResponse.json({ ok: true, data: updatedLoan });
  } catch (error: any) {
    console.error('Update girvi loan error:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Failed to update girvi loan' }, { status: 500 });
  }
}
