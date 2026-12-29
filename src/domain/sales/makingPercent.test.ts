// Implements: FR-POS-03 | Doc: docs/plans/2026-12-29-part3-bills-receipts-khata-calculations.md §1
import { describe, expect, it } from 'vitest';
import { computeSarafaSaleItem } from './sarafaSaleCalc';

const making = (basisPoints: bigint) =>
  computeSarafaSaleItem({
    name: 'ring', metal: 'GOLD', purityPpt: 916, grossWeightMg: 10_000,
    ratePaisePerGram: 1_000_000n, makingType: 'PERCENT', makingValuePaise: basisPoints,
    hallmarkingFeePaise: 0n,
  }).makingChargePaise;

describe('percent making charge is always in basis points', () => {
  it('reads 100 as 1 percent, not 100 percent', () => {
    expect(making(100n)).toBe(100_000n);
    expect(making(101n)).toBe(101_000n);
    expect(making(1200n)).toBe(1_200_000n);
  });
});
