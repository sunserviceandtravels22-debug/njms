// Implements: FR-HOM-02 | Screen: S-02 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §4
// The figures on the three dashboard tabs. Each is read from the ledgers, never stored.
import { Prisma } from '@prisma/client';
import { db } from '@/server/db';
import { addDays, todayInIndia } from '@/domain/dates';
import { billRevenue } from '@/domain/reports/profit';
import { potBalances, AWAITING, DRAWER } from '@/domain/cash/balances';
import { readProfit } from '@/server/services/profit';
import { moneyRows } from '@/server/services/cashEntries';
import { dayRow, unclosedDays } from '@/server/services/days';
import { udhariDue } from '@/server/services/udhariDue';
import { girviAccounts } from '@/server/services/girviAccount';

const day = (d: Date) => d.toISOString().slice(0, 10);
export const SLOW_DAYS = 180; // the oldest bucket of the stock ageing report
const OPEN_UDHARI: Prisma.CustomerCreditWhereInput = { status: { in: ['OPEN', 'PARTIAL', 'OVERDUE'] } };

/** Money that came in from outside today: moves between the shop's own pots are not money in. */
export async function received(date: string) {
  const rows = await db.payment.findMany({
    where: { businessDate: new Date(date), refType: { notIn: ['TRANSFER', 'OPENING'] } },
    select: { direction: true, mode: true, amountPaise: true, reversedOfId: true, flowKind: true },
  });
  let cash = 0n;
  let digital = 0n;
  for (const r of rows) {
    if (r.flowKind === 'CASH_ADJUSTMENT' || r.flowKind === 'TRANSFER') continue;
    // A reversal of money received takes it back off
    const amount = r.reversedOfId ? (r.direction === 'OUT' ? -r.amountPaise : 0n) : r.direction === 'IN' ? r.amountPaise : 0n;
    if (r.mode === 'CASH') cash += amount;
    else digital += amount;
  }
  return { cashPaise: cash, digitalPaise: digital };
}

export async function todayFigures(seesCost: boolean) {
  const today = todayInIndia();
  const [row, unclosed, rates, money, sales, credits, backup, profit] = await Promise.all([
    dayRow(today),
    unclosedDays(today),
    latestRates(),
    received(today),
    db.sale.aggregate({ where: { date: new Date(today), status: { not: 'CANCELLED' } }, _sum: { totalPaise: true }, _count: { _all: true } }),
    db.customerCredit.findMany({ where: { ...OPEN_UDHARI, promiseDate: { lte: new Date(today) } }, include: { payments: true } }),
    db.backupAuditLog.findFirst({ where: { backupType: 'FULL_EXPORT' }, orderBy: { createdAt: 'desc' } }),
    seesCost ? readProfit(today, today) : null,
  ]);
  return {
    date: today,
    day: { state: row?.state ?? 'NOT_OPENED', unclosed: unclosed.length },
    rates,
    bills: sales._count._all,
    salesPaise: sales._sum.totalPaise ?? 0n,
    ...money,
    toCollectPaise: credits.reduce((n, c) => n + udhariDue(c, today).totalPaise, 0n),
    toCollectCount: credits.length,
    profit: profit ? { paise: profit.statement.grossPaise, unknownBills: profit.statement.unknownBills } : null,
    backupDaysAgo: backup ? Math.floor((Date.now() - backup.createdAt.getTime()) / 86_400_000) : null,
  };
}

/** The last rate entered for each, and whether it was entered today. */
async function latestRates() {
  const latest = await db.dailyRate.findFirst({ orderBy: { date: 'desc' } });
  if (!latest) return null;
  const rows = await db.dailyRate.findMany({ where: { date: latest.date } });
  const of = (metal: string, purity: number) => rows.find((r) => r.metal === metal && r.purityPpt === purity)?.ratePaisePerGram ?? null;
  return { isToday: day(latest.date) === todayInIndia(), date: day(latest.date), gold24Paise: of('GOLD', 999), gold22Paise: of('GOLD', 916), silverPaise: of('SILVER', 999) };
}

export async function moneyFigures() {
  const today = todayInIndia();
  const week = addDays(today, 7);
  const [rows, accounts, credits, loans] = await Promise.all([
    moneyRows(db, today),
    db.fundAccount.findMany({ where: { type: 'BANK', active: true }, orderBy: { name: 'asc' } }),
    db.customerCredit.findMany({ where: { ...OPEN_UDHARI, promiseDate: { lte: new Date(week) } }, include: { payments: true, customer: { select: { name: true } } } }),
    db.girviLoan.findMany({ where: { status: { in: ['ACTIVE', 'PARTIAL', 'OVERDUE'] }, dueDate: { lte: new Date(week) } }, include: { items: true, customer: { select: { name: true } } } }),
  ]);
  const pots = potBalances(rows, today, today);
  const closing = (name: string) => pots.find((p) => p.pot === name)?.closingPaise ?? 0n;
  const girvi = await girviAccounts(loans, new Date(today));

  return {
    cashPaise: closing(DRAWER),
    bankPaise: pots.filter((p) => p.pot !== DRAWER && p.pot !== AWAITING).reduce((n, p) => n + p.closingPaise, 0n),
    banks: accounts.map((a) => ({ name: a.name, paise: closing(a.id) })),
    awaitingPaise: closing(AWAITING),
    due: [
      ...credits.map((c) => ({ key: `u-${c.id}`, date: day(c.promiseDate), label: `${c.customer.name} · udhari`, paise: udhariDue(c, today).totalPaise, href: `/customers/${c.customerId}#UDHARI` })),
      ...loans.map((l) => ({ key: `g-${l.id}`, date: day(l.dueDate!), label: `${l.customer.name} · girvi ${l.loanNo}`, paise: girvi.get(l.id)!.totalPayablePaise, href: `/customers/${l.customerId}#GIRVI` })),
    ].sort((a, b) => a.date.localeCompare(b.date)),
  };
}

const monthStart = (iso: string, back: number) => {
  const d = new Date(`${iso.slice(0, 7)}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - back);
  return day(d);
};

export async function businessFigures() {
  const today = todayInIndia();
  const starts = [5, 4, 3, 2, 1, 0].map((back) => monthStart(today, back));
  const months = await Promise.all(
    starts.map(async (from, i) => {
      const to = i === starts.length - 1 ? today : addDays(starts[i + 1], -1);
      const { statement, bills } = await readProfit(from, to);
      return {
        month: from.slice(0, 7),
        bills: bills.length,
        salesPaise: bills.reduce((n, b) => n + billRevenue(b), 0n),
        grossPaise: statement.grossPaise,
        expensesPaise: statement.expensesPaise,
        netPaise: statement.netPaise,
        unknownBills: statement.unknownBills,
        lines: i === starts.length - 1 ? bills : [],
      };
    }),
  );

  // Best categories this month, by sales value
  const current = months[months.length - 1];
  const sold = current.lines.flatMap((b) => b.items.filter((i) => !i.returned).map((i) => i.line));
  const ids = sold.map((i) => i.inventoryItemId).filter(Boolean) as string[];
  const items = await db.inventoryItem.findMany({ where: { id: { in: ids } }, select: { id: true, category: true } });
  const category = new Map(items.map((i) => [i.id, i.category]));
  const totals = new Map<string, { paise: bigint; mg: number }>();
  for (const line of sold) {
    const name = (line.inventoryItemId && category.get(line.inventoryItemId)) || 'Not from stock';
    const t = totals.get(name) ?? { paise: 0n, mg: 0 };
    totals.set(name, { paise: t.paise + line.totalPaise, mg: t.mg + line.netWeightMg });
  }

  const slow = await db.inventoryItem.aggregate({
    where: { status: 'IN_STOCK', createdAt: { lt: new Date(Date.now() - SLOW_DAYS * 86_400_000) } },
    _count: { _all: true },
    _sum: { costPaise: true },
  });

  return {
    months: months.map(({ lines, ...m }) => m),
    categories: [...totals.entries()].map(([name, t]) => ({ name, ...t })).sort((a, b) => Number(b.paise - a.paise)).slice(0, 5),
    slow: { days: SLOW_DAYS, count: slow._count._all, costPaise: slow._sum.costPaise ?? 0n },
    unknownBills: months.reduce((n, m) => n + m.unknownBills, 0),
  };
}
