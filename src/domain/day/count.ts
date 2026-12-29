// Implements: FR-HOM-04 | Screen: S-04 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §2
// Counting the drawer. Boxes left empty mean "not counted", which is not the same as zero.

export const DENOMINATIONS = [500, 200, 100, 50, 20, 10] as const;

export interface DrawerCount {
  notes: Record<string, string>;
  coins: string;
  empty: boolean; // the drawer really has nothing in it
}

export const BLANK_COUNT: DrawerCount = { notes: {}, coins: '', empty: false };

/** The counted rupees in paise, or null when nothing has been counted yet. */
export function countedPaise(count: DrawerCount): bigint | null {
  if (count.empty) return 0n;
  const filled = DENOMINATIONS.some((d) => (count.notes[d] ?? '') !== '') || count.coins !== '';
  if (!filled) return null;
  let paise = BigInt(Math.round((Number(count.coins) || 0) * 100));
  for (const d of DENOMINATIONS) {
    const n = Number(count.notes[d] || 0);
    if (!Number.isInteger(n) || n < 0) return null;
    paise += BigInt(n) * BigInt(d) * 100n;
  }
  return paise;
}
