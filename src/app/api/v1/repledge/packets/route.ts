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
import { vendorAccounts } from '@/server/services/vendorInterest';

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

  // Real dates: what each side has run up since the packet went out
  const lots = [...new Map(links.map((l) => [l.loanId, l.loan])).values()];
  const [owedByLot, allLinks] = await Promise.all([
    vendorAccounts(db, lots, todayInIndia()),
    db.repledgeLink.findMany({ where: { loanId: { in: lots.map((l) => l.id) }, returnedOn: null } }),
  ]);
  const earned = new Map<string, number>();
  for (const link of links) {
    const loan = loans.find((l) => l.id === link.girviId)!;
    const sentOn = link.sentOn ?? link.loan.date ?? link.loan.createdAt;
    const [then, lotThen, paid, lotPaid] = await Promise.all([
      girviAccounts([loan], sentOn),
      vendorAccounts(db, [link.loan], sentOn.toISOString().slice(0, 10)),
      db.payment.findMany({ where: { refType: 'GIRVI', refId: loan.loanNo, flowKind: 'GIRVI_INTEREST_IN', reversedOfId: null, businessDate: { gt: sentOn } } }),
      db.payment.findMany({ where: { refType: 'REPLEDGE', refId: link.loanId, flowKind: 'REPLEDGE_INTEREST_OUT', reversedOfId: null, businessDate: { gt: sentOn } } }),
    ]);
    const total = allLinks.filter((l) => l.loanId === link.loanId).reduce((n, l) => n + Number(l.allocatedPrincipalPaise), 0);
    const share = total > 0 ? Number(link.allocatedPrincipalPaise) / total : 1;
    const customer = Number(accounts.get(loan.id)!.interestDuePaise - then.get(loan.id)!.interestDuePaise) + paid.reduce((n, p) => n + Number(p.amountPaise), 0);
    const vendor = (Number(owedByLot.get(link.loanId)!.interestDuePaise - lotThen.get(link.loanId)!.interestDuePaise) + lotPaid.reduce((n, p) => n + Number(p.amountPaise), 0)) * share;
    earned.set(link.id, Math.round(customer - vendor) / 100);
  }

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
    // Pay-off of one packet: its share of the principal and of the interest still owed on the lot
    let payOffRupees = 0;
    if (link) {
      const out = allLinks.filter((l) => l.loanId === link.loanId);
      const total = out.reduce((n, l) => n + l.allocatedPrincipalPaise, 0n);
      const lot = owedByLot.get(link.loanId)!;
      const mayStay = total - link.allocatedPrincipalPaise;
      const principalPart = lot.principalOpenPaise > mayStay ? lot.principalOpenPaise - mayStay : 0n;
      const interestPart = out.length === 1 || total === 0n ? lot.interestDuePaise : (lot.interestDuePaise * link.allocatedPrincipalPaise) / total;
      payOffRupees = paiseToRupees(principalPart + interestPart);
    }
    const warnings: string[] = [];
    if (link) {
      if (vendorRatePct >= Number(loan.interestRatePerMonthPct)) warnings.push('the vendor charges as much as you do, or more');
      if (link.allocatedPrincipalPaise > account.totalPayablePaise) warnings.push('the vendor gave more than the customer owes');
      if (link.loan.dueDate && loan.dueDate && link.loan.dueDate < loan.dueDate) warnings.push('the vendor’s date comes before the customer’s');
    }

    return {
      consent: !loan.notes?.includes('RepledgeConsent: NO'),
      dueDate: loan.dueDate ? loan.dueDate.toISOString().slice(0, 10) : null,
      payOffRupees,
      earnedRupees: link ? (earned.get(link.id) ?? 0) : 0,
      warnings,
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
