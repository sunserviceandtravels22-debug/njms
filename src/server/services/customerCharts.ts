// Implements: FR-CUS-06 | Screen: S-21 | Doc: docs/plans/2026-12-29-part2-customer-list-and-360.md §3.4, §3.5
// Chart data and plain facts for one customer, worked out from records already read.
import type { CreditPayment, CustomerCredit, GirviLoan, Payment, Sale, SaleItem } from '@prisma/client';
import { db } from '@/server/db';
import { paiseToRupees } from '@/domain/money';
import { addDays, monthStartBefore, todayInIndia } from '@/domain/dates';
import { calculateGirviInterest } from '@/domain/interest/girviInterest';
import { isReturned } from '@/server/services/saleReversal';

const day = (d: Date) => d.toISOString().slice(0, 10);

export async function customerCharts(
  sales: Array<Sale & { items: SaleItem[] }>,
  payments: Payment[],
  openGirvi: GirviLoan[],
  credits: Array<CustomerCredit & { payments: CreditPayment[] }>,
) {
  const today = todayInIndia();
  const kept = sales.filter((s) => s.status !== 'CANCELLED');

  // Money received, the last twelve months
  const moneyByMonth = Array.from({ length: 12 }, (_, i) => monthStartBefore(today, 11 - i).slice(0, 7)).map((month) => ({
    name: month,
    value: Math.round(
      payments
        .filter((p) => day(p.businessDate).startsWith(month))
        .reduce((n, p) => n + (p.direction === 'IN' ? 1 : 0) * paiseToRupees(p.amountPaise), 0),
    ),
  }));

  const lines = kept.flatMap((s) => s.items).filter((i) => !isReturned(i));
  const items = await db.inventoryItem.findMany({ where: { id: { in: lines.map((l) => l.inventoryItemId ?? '') } }, select: { id: true, category: true } });
  const byCategory = new Map<string, number>();
  for (const line of lines) {
    const name = items.find((i) => i.id === line.inventoryItemId)?.category ?? 'Other';
    byCategory.set(name, (byCategory.get(name) ?? 0) + paiseToRupees(line.totalPaise));
  }

  // What the open girvi loans will have earned, month by month, under each method
  const girviGrowth = Array.from({ length: 13 }, (_, m) => {
    const at = addDays(today, m * 30);
    const total = (mode: 'SIMPLE' | 'COMPOUND_YEARLY') =>
      openGirvi.reduce(
        (n, l) =>
          n +
          paiseToRupees(
            calculateGirviInterest({
              principalPaise: l.principalPaise,
              ratePerMonthPct: Number(l.interestRatePerMonthPct),
              pledgeDate: l.date,
              asOfDate: at,
              interestMode: mode,
            }).suggestedInterestPaise,
          ),
        0,
      );
    return { name: m === 0 ? 'Now' : `+${m}m`, simple: Math.round(total('SIMPLE')), compound: Math.round(total('COMPOUND_YEARLY')) };
  });

  // Days after the promised date each udhari was cleared, or has been waiting
  const lateness = credits.map((c) => {
    const closed = c.status === 'CLOSED';
    const paid = c.payments.filter((p) => !p.reversedAt);
    const last = closed && paid.length ? day(paid.reduce((a, b) => (a.paymentDate > b.paymentDate ? a : b)).paymentDate) : today;
    return { name: c.creditNo, days: Math.max(0, Math.floor((Date.parse(last) - Date.parse(day(c.promiseDate))) / 86_400_000)), closed };
  });
  const closed = lateness.filter((l) => l.closed);

  return {
    charts: {
      moneyByMonth,
      byCategory: [...byCategory].map(([name, value]) => ({ name, value: Math.round(value) })).sort((a, b) => b.value - a.value),
      girviGrowth: openGirvi.length ? girviGrowth : [],
      lateness,
    },
    facts: {
      bills: kept.length,
      averageBillRupees: kept.length ? Math.round(kept.reduce((n, s) => n + paiseToRupees(s.totalPaise), 0) / kept.length) : 0,
      lastBill: kept.length ? day(kept.reduce((a, b) => (a.date > b.date ? a : b)).date) : null,
      onTimePct: closed.length ? Math.round((closed.filter((l) => l.days === 0).length * 100) / closed.length) : null,
    },
  };
}
