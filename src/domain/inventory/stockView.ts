// Implements: FR-INV-05 | Screen: S-20 | Doc: docs/plans/2026-12-29-part5-inventory.md §4
// Pure sums used by the stock screens.

export interface Weighed {
  quantity: number;
  netWeightMg: number;
  purityPpt: number;
  metal: string;
  costPaise: bigint | null;
}

export const fineMg = (netMg: number, purityPpt: number) => Math.round((netMg * purityPpt) / 1000);

export function stockTotals(items: Weighed[]) {
  const t = { entries: items.length, pieces: 0, netMg: 0, goldFineMg: 0, silverFineMg: 0, costPaise: 0n, withoutCost: 0 };
  for (const i of items) {
    t.pieces += Math.max(0, i.quantity);
    t.netMg += i.netWeightMg;
    if (i.metal === 'GOLD') t.goldFineMg += fineMg(i.netWeightMg, i.purityPpt);
    if (i.metal === 'SILVER') t.silverFineMg += fineMg(i.netWeightMg, i.purityPpt);
    if (i.costPaise === null) t.withoutCost++;
    else t.costPaise += i.costPaise;
  }
  return t;
}

export const AGE_BUCKETS = [
  { key: 'd90', label: '0 to 90 days', from: 0, to: 90 },
  { key: 'd180', label: '91 to 180 days', from: 91, to: 180 },
  { key: 'd365', label: '181 to 365 days', from: 181, to: 365 },
  { key: 'old', label: 'Over a year', from: 366, to: Number.MAX_SAFE_INTEGER },
] as const;

export const ageDays = (createdAt: Date, now: Date = new Date()) => Math.floor((now.getTime() - createdAt.getTime()) / 86_400_000);
export const ageBucket = (days: number) => AGE_BUCKETS.find((b) => days <= b.to)!.key;
