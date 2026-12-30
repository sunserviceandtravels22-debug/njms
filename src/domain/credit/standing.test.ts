// Implements: FR-CRD-09 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §7.3
import { describe, expect, it } from 'vitest';
import { instalmentState, standingOf } from './standing';

const clean = { maxDaysLate: 0, underWater: false, onTimePct: 90, owedPaise: 100, creditLimitPaise: 0 };

describe('standing', () => {
  it('says why', () => {
    expect(standingOf(clean)).toEqual({ standing: 'GOOD', reasons: [] });
    expect(standingOf({ ...clean, maxDaysLate: 5 }).standing).toBe('WATCH');
    expect(standingOf({ ...clean, maxDaysLate: 91 }).standing).toBe('STOP');
    expect(standingOf({ ...clean, creditLimitPaise: 50 }).reasons).toEqual(['over their credit limit']);
    expect(standingOf({ ...clean, maxDaysLate: 200, override: 'GOOD' }).standing).toBe('GOOD');
  });
});

describe('instalments', () => {
  it('counts the ones missed and names the next', () => {
    const s = instalmentState({ eachPaise: 1000, everyDays: 30, start: '2030-01-01' }, 3500, 1000, '2030-03-15');
    expect(s.rows.map((r) => r.paise)).toEqual([1000, 1000, 1000, 500]);
    expect([s.missed, s.next]).toEqual([2, '2030-01-31']);
  });
});
