// Implements: FR-RPT-03 | Doc: docs/plans/2026-12-29-part1-wholesaler-metal-billing-plan.md §4.3
// What the goods on a bill cost us. It is fixed on the bill line at the time of sale, so a
// return gives back exactly that. A piece with no recorded cost stays "not known".
import type { InventoryItem, Metal, Prisma } from '@prisma/client';
import { postEntry } from '@/server/services/accounting';

type Tx = Prisma.TransactionClient;

/** The share of an item's cost that leaves with this sale. A lot gives up its share by weight. */
export function costOfSold(item: Pick<InventoryItem, 'costPaise' | 'trackingMode' | 'netWeightMg'>, soldNetMg: number) {
  if (item.costPaise === null) return null;
  if (item.trackingMode === 'UNIQUE' || soldNetMg >= item.netWeightMg || item.netWeightMg <= 0) return item.costPaise;
  return (item.costPaise * BigInt(soldNetMg) * 2n + BigInt(item.netWeightMg)) / (BigInt(item.netWeightMg) * 2n);
}

/**
 * Move cost between stock and cost of goods sold. `back` puts it into stock again
 * (cancel, return, exchange).
 */
export async function postCost(
  tx: Tx,
  input: {
    date: Date;
    refType: string;
    invoiceNo: string;
    userId: string;
    rows: Array<{ metal: Metal; costPaise: bigint | null }>;
    back?: boolean;
  },
) {
  for (const [metal, account] of [['GOLD', '1003'], ['SILVER', '1004']] as const) {
    const amount = input.rows.filter((r) => r.metal === metal).reduce((n, r) => n + (r.costPaise ?? 0n), 0n);
    if (amount <= 0n) continue;
    const [from, to] = input.back ? [account, '4003'] : ['4003', account];
    await postEntry(tx, {
      date: input.date,
      refType: input.refType,
      refId: input.invoiceNo,
      narration: `Cost of ${metal.toLowerCase()} ${input.back ? 'back into stock' : 'sold'} on ${input.invoiceNo}`,
      userId: input.userId,
      lines: [
        { accountCode: from, debitPaise: amount, creditPaise: 0n },
        { accountCode: to, debitPaise: 0n, creditPaise: amount },
      ],
    });
  }
}
