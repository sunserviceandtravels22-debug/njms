// Implements: FR-RPT-03 | Doc: docs/plans/2026-12-29-part7-sales-history.md §3
// Profit on a bill: what the customer paid before tax, less what the goods cost. If any
// piece still on the bill has no recorded cost, the profit is not known, never guessed.

export interface ProfitItem {
  totalPaise: bigint;
  costPaise: bigint | null;
  returned: boolean;
}

export function billProfit(bill: { taxablePaise: bigint; serviceChargePaise: bigint; items: ProfitItem[] }): bigint | null {
  const kept = bill.items.filter((i) => !i.returned);
  if (kept.some((i) => i.costPaise === null)) return null;

  const allTotal = bill.items.reduce((n, i) => n + i.totalPaise, 0n);
  const keptTotal = kept.reduce((n, i) => n + i.totalPaise, 0n);
  // The goods' share of the bill after discount; a returned piece takes its share with it
  const goods = bill.taxablePaise - bill.serviceChargePaise;
  const earned = (allTotal > 0n ? (goods * keptTotal) / allTotal : 0n) + bill.serviceChargePaise;
  return earned - kept.reduce((n, i) => n + i.costPaise!, 0n);
}
