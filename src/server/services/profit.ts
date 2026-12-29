// Implements: FR-RPT-03 | Screen: S-61 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §5
// Reading the bills and books for the profit statement, and recording costs that were missing.
import type { Prisma } from '@prisma/client';
import { db } from '@/server/db';
import { todayInIndia } from '@/domain/dates';
import { profitStatement, type AccountTotal } from '@/domain/reports/profit';
import { postEntry } from '@/server/services/accounting';
import { writeLog } from '@/server/services/activityLog';
import { isReturned } from '@/server/services/saleReversal';
import { syncStock } from '@/server/services/stockLedger';

export async function readProfit(from: string, to: string) {
  const range = { gte: new Date(from), lte: new Date(to) };
  const [sales, lines, goods] = await Promise.all([
    db.sale.findMany({
      where: { date: range, status: { not: 'CANCELLED' } },
      include: { items: true, customer: { select: { name: true } } },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    }),
    db.glLine.findMany({
      where: { journal: { journalDate: range }, account: { type: { in: ['INCOME', 'EXPENSE'] } } },
      include: { account: true },
    }),
    // Goods handed over on udhari with no bill: a sale that has no cost and no bill
    db.glLine.aggregate({
      where: { account: { code: '3001' }, journal: { journalDate: range, refType: 'UDHARI_GIVEN' } },
      _sum: { creditPaise: true, debitPaise: true },
    }),
  ]);

  const totals = new Map<string, AccountTotal>();
  for (const l of lines) {
    const type = l.account.type as 'INCOME' | 'EXPENSE';
    const row = totals.get(l.account.code) ?? { code: l.account.code, name: l.account.name, type, paise: 0n };
    row.paise += type === 'INCOME' ? l.creditPaise - l.debitPaise : l.debitPaise - l.creditPaise;
    totals.set(l.account.code, row);
  }

  const bills = sales.map((s) => ({
    sale: s,
    taxablePaise: s.taxablePaise,
    serviceChargePaise: s.serviceChargePaise,
    items: s.items.map((i) => ({ totalPaise: i.totalPaise, costPaise: i.costPaise, returned: isReturned(i), line: i })),
  }));

  return {
    statement: profitStatement(bills, [...totals.values()].sort((a, b) => a.code.localeCompare(b.code))),
    bills,
    unbilledGoodsPaise: (goods._sum.creditPaise ?? 0n) - (goods._sum.debitPaise ?? 0n),
  };
}

/** Record what a sold piece cost, for a bill entered without it. */
export async function enterCost(
  tx: Prisma.TransactionClient,
  input: { saleItemId: string; costPaise: bigint; estimate: boolean; userId: string },
) {
  if (input.costPaise <= 0n) throw new Error('Enter the cost');
  const line = await tx.saleItem.findUnique({ where: { id: input.saleItemId }, include: { sale: true } });
  if (!line) throw new Error('Bill line not found');
  if (line.sale.status === 'CANCELLED') throw new Error('This bill was cancelled');
  if (isReturned(line)) throw new Error('This piece was returned');
  const change = input.costPaise - (line.costPaise ?? 0n);

  await tx.saleItem.update({ where: { id: line.id }, data: { costPaise: input.costPaise, costIsEstimate: input.estimate } });
  if (line.inventoryItemId) {
    await tx.inventoryItem.updateMany({
      where: { id: line.inventoryItemId, costPaise: null, status: 'SOLD', trackingMode: 'UNIQUE' },
      data: { costPaise: input.costPaise },
    });
    await syncStock(tx, [line.inventoryItemId], { type: 'ADJUSTMENT', userId: input.userId, refType: 'INVENTORY', refId: line.inventoryItemId, reason: 'Cost entered' });
  }
  // The piece was never in the stock account, so the other side is the owner's own stock
  if (change !== 0n) {
    const up = change > 0n;
    const amount = up ? change : -change;
    await postEntry(tx, {
      date: new Date(todayInIndia()),
      refType: 'COST_ENTRY',
      refId: line.sale.invoiceNo,
      narration: `Cost of ${line.name} on ${line.sale.invoiceNo}${input.estimate ? ' (estimate)' : ''}`,
      userId: input.userId,
      lines: [
        { accountCode: up ? '4003' : '2501', debitPaise: amount, creditPaise: 0n },
        { accountCode: up ? '2501' : '4003', debitPaise: 0n, creditPaise: amount },
      ],
    });
  }
  await writeLog({
    tx,
    userId: input.userId,
    module: 'SALES',
    entityType: 'SALE_ITEM',
    entityId: line.id,
    action: 'COST_ENTERED',
    before: { cost: line.costPaise === null ? null : Number(line.costPaise) / 100 },
    after: { bill: line.sale.invoiceNo, item: line.name, cost: Number(input.costPaise) / 100, estimate: input.estimate },
  });
}

/** Stock that carries a cost the accounts do not hold, e.g. added before stock was booked. */
export async function unbookedStock(client: Prisma.TransactionClient | typeof db = db) {
  const items = await client.inventoryItem.findMany({
    where: { status: 'IN_STOCK', ownership: 'OWNED', costPaise: { gt: 0 }, supplierBillLineId: null, memoInLineId: null },
  });
  if (!items.length) return [];
  const lines = await client.glLine.findMany({
    where: {
      account: { code: { in: ['1003', '1004'] } },
      journal: { refId: { in: items.map((i) => i.id) }, refType: { in: ['STOCK_IN', 'STOCK_COST', 'STOCK_OUT'] } },
    },
    include: { journal: { select: { refId: true } } },
  });
  const held = new Map<string, bigint>();
  for (const l of lines) held.set(l.journal.refId, (held.get(l.journal.refId) ?? 0n) + l.debitPaise - l.creditPaise);
  return items.filter((i) => (held.get(i.id) ?? 0n) !== i.costPaise);
}
