// Implements: FR-GIR-12 | Component: C-31 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §1
// One definition of how stretched a pledge is: everything due (principal and interest)
// against what the metal is worth. Every screen uses this.

export type Band = 'SAFE' | 'NEAR' | 'OVER' | 'UNDER_WATER' | 'UNKNOWN';

export interface Leverage {
  duePaise: bigint;
  valuePaise: bigint;
  limitPct: number;
  leveragePct: number | null; // due ÷ value
  lentPct: number | null; // principal ÷ value
  roomPaise: bigint; // limit × value − due; negative means over
  band: Band;
}

const pct = (part: bigint, whole: bigint) => (whole > 0n ? Math.round((Number(part) / Number(whole)) * 1000) / 10 : null);

/** NEAR starts this many points under the limit. */
export const NEAR_POINTS = 10;

export function leverage(input: { valuePaise: bigint; principalPaise: bigint; interestPaise: bigint; limitPct: number }): Leverage {
  const duePaise = input.principalPaise + input.interestPaise;
  const ceiling = BigInt(Math.round((Number(input.valuePaise) * input.limitPct) / 100));
  const leveragePct = pct(duePaise, input.valuePaise);
  const band: Band =
    leveragePct === null
      ? 'UNKNOWN'
      : duePaise >= input.valuePaise
        ? 'UNDER_WATER'
        : duePaise > ceiling
          ? 'OVER'
          : leveragePct > input.limitPct - NEAR_POINTS
            ? 'NEAR'
            : 'SAFE';
  return {
    duePaise,
    valuePaise: input.valuePaise,
    limitPct: input.limitPct,
    leveragePct,
    lentPct: pct(input.principalPaise, input.valuePaise),
    roomPaise: ceiling - duePaise,
    band,
  };
}

export const BAND_WORDS: Record<Band, { label: string; symbol: string }> = {
  SAFE: { label: 'Safe', symbol: '✓' },
  NEAR: { label: 'Near limit', symbol: '●' },
  OVER: { label: 'Over limit', symbol: '▲' },
  UNDER_WATER: { label: 'Under water', symbol: '⚠' },
  UNKNOWN: { label: 'No value', symbol: '?' },
};
