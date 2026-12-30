// Implements: FR-HOM-05 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §10.8
import { describe, expect, it } from 'vitest';
import { nextStep, stateOf } from './work';

const item = { level: 'TODAY' as const, amountPaise: 5000 };
const note = { snoozeUntil: null, snoozeRank: null, dismissedAmountPaise: null, dismissed: false, promiseDate: null };

describe('work list', () => {
  it('brings a postponed matter back when it gets worse', () => {
    const later = { ...note, snoozeUntil: '2030-01-10', snoozeRank: 1 };
    expect(stateOf(item, later, '2030-01-05')).toBe('later');
    expect(stateOf({ ...item, level: 'NOW' }, later, '2030-01-05')).toBe('open');
    expect(stateOf(item, later, '2030-01-10')).toBe('open');
  });

  it('keeps a dismissed matter away until its figure changes', () => {
    const gone = { ...note, dismissed: true, dismissedAmountPaise: 5000 };
    expect(stateOf(item, gone, '2030-01-05')).toBe('dismissed');
    expect(stateOf({ ...item, amountPaise: 6000 }, gone, '2030-01-05')).toBe('open');
  });

  it('waits for a promise until its day has passed', () => {
    const promised = { ...note, promiseDate: '2030-01-07' };
    expect(stateOf(item, promised, '2030-01-07')).toBe('promised');
    expect(stateOf(item, promised, '2030-01-08')).toBe('open');
  });

  it('names the next step', () => {
    const words = ['Message', 'Call', 'Take a promise'];
    expect([nextStep(0, [3, 7], words), nextStep(5, [3, 7], words), nextStep(40, [3, 7], words)]).toEqual(words);
  });
});
