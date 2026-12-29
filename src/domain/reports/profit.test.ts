// Implements: FR-RPT-03 | Doc: docs/plans/2026-12-29-part7-sales-history.md §3
import { describe, expect, it } from 'vitest';
import { billProfit } from './profit';

const item = (totalPaise: bigint, costPaise: bigint | null, returned = false) => ({ totalPaise, costPaise, returned });

describe('profit on a bill', () => {
  it('takes cost and the bill discount off what was paid before tax', () => {
    expect(billProfit({ taxablePaise: 190_000n, serviceChargePaise: 0n, items: [item(100_000n, 80_000n), item(100_000n, 70_000n)] })).toBe(40_000n);
  });

  it('is not known when a piece has no cost', () => {
    expect(billProfit({ taxablePaise: 100_000n, serviceChargePaise: 0n, items: [item(100_000n, null)] })).toBeNull();
  });

  it('leaves a returned piece out, cost and price alike', () => {
    expect(billProfit({ taxablePaise: 200_000n, serviceChargePaise: 0n, items: [item(100_000n, 80_000n), item(100_000n, null, true)] })).toBe(20_000n);
  });

  it('counts a repair charge as earned with no cost', () => {
    expect(billProfit({ taxablePaise: 25_000n, serviceChargePaise: 25_000n, items: [] })).toBe(25_000n);
  });
});
