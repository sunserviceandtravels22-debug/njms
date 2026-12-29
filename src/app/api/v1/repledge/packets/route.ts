// Implements: FR-VGR-03 | Screen: S-55 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §8
// One row per open girvi packet, whether it is with us or with a vendor.
import { todayInIndia } from '@/domain/dates';
import { NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { paiseToRupees, rupeesToPaise } from '@/domain/money';
import { mgToGrams } from '@/domain/weight';
import { calculateGirviItemValuation, parsePurityToPctAndPpt } from '@/domain/girvi/girviValuation';
import { packetFigures } from '@/domain/repledge/packetMeter';
import { getLiveDashboardRates } from '@/server/services/dailyRates';
import { girviAccounts } from '@/server/services/girviAccount';

export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  const loans = await db.girviLoan.findMany({
    where: { status: { in: ['ACTIVE', 'PARTIAL', 'OVERDUE'] } },
    include: { customer: true, items: true },
    orderBy: { date: 'asc' },
  });
  const [links, accounts, rates] = await Promise.all([
    db.repledgeLink.findMany({
      where: { girviId: { in: loans.map((l) => l.id) }, returnedOn: null, loan: { status: { in: ['PLANNED', 'ACTIVE', 'PARTIAL'] } } },
      include: { loan: true },
    }),
    girviAccounts(loans, new Date(todayInIndia())),
    getLiveDashboardRates(),
  ]);

  const rows = loans.map((loan) => {
    const link = links.find((l) => l.girviId === loan.id) ?? null;
    const account = accounts.get(loan.id)!;
    const valueRupees = loan.items
      .filter((i) => !i.isReleased)
      .reduce((n, i) => {
        const metal = i.metal === 'SILVER' ? ('SILVER' as const) : ('GOLD' as const);
        return (
          n +
          calculateGirviItemValuation({
            metal,
            grossWeightGrams: mgToGrams(i.grossWeightMg),
            stoneDeductionGrams: mgToGrams(i.stoneWeightMg),
            purityPct: parsePurityToPctAndPpt(i.purity, metal).purityPct,
            fineRateRupeesPerGram: metal === 'SILVER' ? rates.silver999PerGram : rates.gold24PerGram,
          }).fullMetalValueRupees
        );
      }, 0);
    const vendorRatePct = link ? link.loan.rateBp / 100 / (String(link.loan.ratePeriod) === 'YEAR' ? 12 : 1) : 0;
    const figures = packetFigures({
      customerPaise: account.principalOpenPaise,
      customerRatePct: Number(loan.interestRatePerMonthPct),
      vendorPaise: link?.allocatedPrincipalPaise ?? 0n,
      vendorRatePct,
      valuePaise: rupeesToPaise(valueRupees),
    });
    return {
      girviId: loan.id,
      loanNo: loan.loanNo,
      customer: loan.customer.name,
      weightGrams: mgToGrams(loan.items.reduce((n, i) => n + i.netWeightMg, 0)),
      customerRupees: paiseToRupees(account.principalOpenPaise),
      customerDueRupees: paiseToRupees(account.totalPayablePaise),
      customerRatePct: Number(loan.interestRatePerMonthPct),
      valueRupees,
      vendor: link?.loan.vendorId ?? null,
      vendorRupees: link ? paiseToRupees(link.allocatedPrincipalPaise) : 0,
      vendorRatePct,
      recall: link?.recallStatus ?? null,
      daysWithVendor: link ? Math.max(0, Math.floor((Date.now() - (link.sentOn ?? link.loan.date ?? new Date()).getTime()) / 86_400_000)) : null,
      ratioPct: figures.ratioPct,
      customerLtvPct: figures.customerLtvPct,
      vendorLtvPct: figures.vendorLtvPct,
      monthlySpreadRupees: paiseToRupees(figures.monthlySpreadPaise),
      extraRupees: link ? paiseToRupees(figures.extraOverLoanPaise) : 0,
    };
  });

  return NextResponse.json({ ok: true, data: rows });
}
