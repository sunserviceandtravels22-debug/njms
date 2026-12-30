// Implements: FR-GIR-12 | Component: C-31 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §1
// The one leverage meter: fill is everything due, the white mark is principal alone,
// the black mark is the limit. A word and a symbol go with the colour.
import React from 'react';
import { BAND_WORDS, type Band } from '@/domain/girvi/leverage';

const FILL: Record<Band, string> = { SAFE: 'bg-success', NEAR: 'bg-amber-500', OVER: 'bg-danger', UNDER_WATER: 'bg-danger', UNKNOWN: 'bg-surface-2' };
const TEXT: Record<Band, string> = { SAFE: 'text-success', NEAR: 'text-amber-700', OVER: 'text-danger', UNDER_WATER: 'text-danger', UNKNOWN: 'text-muted' };

const rupees = (n: number) => `₹${Math.abs(Math.round(n)).toLocaleString('en-IN')}`;

export function LeverageMeter({
  leveragePct,
  lentPct,
  limitPct,
  band,
  roomRupees,
  compact = false,
}: {
  leveragePct: number | null;
  lentPct?: number | null;
  limitPct: number;
  band: Band;
  roomRupees?: number;
  compact?: boolean;
}) {
  const words = BAND_WORDS[band];
  const width = (n: number | null | undefined) => `${Math.min(100, Math.max(0, n ?? 0))}%`;
  return (
    <span className="block">
      <span
        className="relative block h-2.5 rounded-full bg-surface-2"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={leveragePct ?? undefined}
        aria-label="Due against metal value"
      >
        <span className={`absolute inset-y-0 left-0 rounded-full ${FILL[band]}`} style={{ width: width(leveragePct) }} />
        {lentPct != null && lentPct < (leveragePct ?? 0) && <span className="absolute inset-y-0.5 w-0.5 bg-white" style={{ left: width(lentPct) }} />}
        <span className="absolute -inset-y-0.5 w-0.5 bg-ink" style={{ left: width(limitPct) }} />
      </span>
      <span className="flex justify-between gap-2 pt-1 text-xs">
        <span className={TEXT[band]}>
          {words.symbol} {words.label}
          {leveragePct !== null && ` · ${leveragePct}%`}
        </span>
        {!compact && roomRupees !== undefined && leveragePct !== null && (
          <span className="text-muted">{roomRupees >= 0 ? `room ${rupees(roomRupees)}` : `over by ${rupees(roomRupees)}`} · limit {limitPct}%</span>
        )}
      </span>
    </span>
  );
}
