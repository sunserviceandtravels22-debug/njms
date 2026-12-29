// Implements: FR-INV-15 | Doc: docs/plans/2026-12-29-part1-wholesaler-metal-billing-plan.md §8
import { describe, expect, it } from 'vitest';
import { effectOfMove, netPosition } from './position';

describe('metal position', () => {
  const parts = { stockMg: 300_000, oldMetalMg: 20_000, karigarMg: 10_000, advanceMg: 0, owedMg: 92_000, customerDepositMg: 16_000, ordersMg: 10_000 };

  it('takes away what must be given from what is held', () => {
    expect(netPosition(parts)).toEqual({ haveMg: 330_000, giveMg: 118_000, netMg: 212_000 });
    expect(effectOfMove(212_000, 100)).toBe(21_200);
  });

  it('is negative when more is owed than held', () => {
    expect(netPosition({ ...parts, owedMg: 400_000 }).netMg).toBeLessThan(0);
  });
});
