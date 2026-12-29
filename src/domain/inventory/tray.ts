// Implements: FR-INV-14 | Screen: S-224 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §8
// A tray is weighed as it is. What it should weigh is its pieces plus the empty tray.

export interface TrayDef {
  id: string;
  metal: string;
  categories: string[];
  purityPpt: number | null;
  tareMg: number;
}

export interface TrayItem {
  id: string;
  metal: string;
  category: string;
  purityPpt: number;
  grossWeightMg: number;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Each piece belongs to the first tray that takes it, so nothing is counted twice. */
export function assignToTrays<T extends TrayItem>(trays: TrayDef[], items: T[]) {
  const inTray = new Map<string, T[]>(trays.map((t) => [t.id, []]));
  const loose: T[] = [];
  for (const item of items) {
    const tray = trays.find(
      (t) => t.metal === item.metal && t.categories.some((c) => same(c, item.category)) && (t.purityPpt === null || t.purityPpt === item.purityPpt),
    );
    if (tray) inTray.get(tray.id)!.push(item);
    else loose.push(item);
  }
  return { inTray, loose };
}

export const expectedMg = (tray: TrayDef, items: TrayItem[]) => tray.tareMg + items.reduce((n, i) => n + i.grossWeightMg, 0);

export type Verdict = 'MATCHES' | 'SHORT' | 'EXTRA' | 'CHECK_UNIT';

/** `CHECK_UNIT` is a reading so far out that grams were probably typed as something else. */
export function judge(scaleMg: number, expected: number, toleranceMg: number): { differenceMg: number; verdict: Verdict } {
  const differenceMg = scaleMg - expected;
  if (expected > 0 && (scaleMg >= expected * 10 || scaleMg * 10 <= expected)) return { differenceMg, verdict: 'CHECK_UNIT' };
  if (Math.abs(differenceMg) <= toleranceMg) return { differenceMg, verdict: 'MATCHES' };
  return { differenceMg, verdict: differenceMg < 0 ? 'SHORT' : 'EXTRA' };
}

/** Pieces whose weight alone would explain a shortfall: the first places to look. */
export function likelyMissing<T extends TrayItem>(items: T[], differenceMg: number, toleranceMg: number) {
  if (differenceMg >= -toleranceMg) return [];
  return items.filter((i) => Math.abs(i.grossWeightMg + differenceMg) <= toleranceMg);
}
