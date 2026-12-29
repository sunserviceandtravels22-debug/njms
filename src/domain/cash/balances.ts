// Implements: FR-CSH-01 | Screen: S-50 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §9
// Where the money is: the drawer, each bank, and UPI or card receipts not yet in the bank.
// Worked out from every entry, never from one page of them.

export interface MoneyRow {
  id: string;
  date: string; // YYYY-MM-DD
  direction: 'IN' | 'OUT';
  mode: string;
  amountPaise: bigint;
  reversedOfId: string | null;
  settled: boolean; // UPI or card money that has reached the bank
  chargePaise: bigint;
  fundAccountId: string | null;
}

export const DRAWER = 'DRAWER';
export const BANK = 'BANK'; // bank money not tied to a named account
export const AWAITING = 'AWAITING';

/** Which pot a row moves. A reversal takes money from wherever the original put it. */
export function potOf(row: MoneyRow, byId: Map<string, MoneyRow>): string {
  const of = (row.reversedOfId && byId.get(row.reversedOfId)) || row;
  if (of.mode === 'CASH') return DRAWER;
  if ((of.mode === 'UPI' || of.mode === 'CARD') && of.direction === 'IN' && !of.settled) return AWAITING;
  return of.fundAccountId || BANK;
}

/** How much a row changes its pot. Charges taken out of a settled receipt never arrive. */
export function effectOf(row: MoneyRow, byId: Map<string, MoneyRow>): bigint {
  const amount = row.direction === 'IN' ? row.amountPaise : -row.amountPaise;
  const of = (row.reversedOfId && byId.get(row.reversedOfId)) || row;
  const charge = of.settled ? of.chargePaise : 0n;
  if (charge === 0n) return amount;
  return row.direction === 'IN' ? amount - charge : amount + charge;
}

export interface PotBalance {
  pot: string;
  openingPaise: bigint;
  inPaise: bigint;
  outPaise: bigint;
  closingPaise: bigint;
}

/** Opening, in, out and closing of every pot for the period. */
export function potBalances(rows: MoneyRow[], from: string, to: string): PotBalance[] {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const pots = new Map<string, PotBalance>();
  const pot = (name: string) => {
    let p = pots.get(name);
    if (!p) pots.set(name, (p = { pot: name, openingPaise: 0n, inPaise: 0n, outPaise: 0n, closingPaise: 0n }));
    return p;
  };
  for (const row of rows) {
    if (row.date > to) continue;
    const p = pot(potOf(row, byId));
    const effect = effectOf(row, byId);
    if (row.date < from) p.openingPaise += effect;
    else if (effect >= 0n) p.inPaise += effect;
    else p.outPaise += -effect;
    p.closingPaise += effect;
  }
  return [...pots.values()];
}
