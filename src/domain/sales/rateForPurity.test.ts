// Implements: FR-POS-02 | Doc: docs/plans/2026-12-29-part1-wholesaler-metal-billing-plan.md §7
import { describe, expect, it } from 'vitest';
import { NO_RATES, rateForPurity } from './rateForPurity';

const rates = { gold24: 10_000, gold22: 9_200, gold18: 7_600, gold14: 5_900, silver999: 120, silver925: 112 };

describe('rate by purity', () => {
  it('bills 24K at the 24K rate, not the 22K rate', () => {
    expect(rateForPurity('GOLD', 999, rates)).toBe(10_000);
    expect(rateForPurity('GOLD', 916, rates)).toBe(9_200);
    expect(rateForPurity('GOLD', 750, rates)).toBe(7_600);
  });

  it('works out a purity that has no saved rate', () => {
    expect(rateForPurity('GOLD', 800, rates)).toBe(8008.01);
    expect(rateForPurity('SILVER', 800, rates)).toBe(96.1);
  });

  it('bills fine silver at the fine silver rate', () => {
    expect(rateForPurity('SILVER', 999, rates)).toBe(120);
    expect(rateForPurity('SILVER', 925, rates)).toBe(112);
  });

  it('gives no rate when none is saved', () => {
    expect(rateForPurity('GOLD', 916, NO_RATES)).toBe(0);
    expect(rateForPurity('SILVER', 925, NO_RATES)).toBe(0);
  });
});
