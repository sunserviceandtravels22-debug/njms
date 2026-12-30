// Implements: FR-GIR-12 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §1
import { describe, expect, it } from 'vitest';
import { leverage } from './leverage';

const at = (principal: number, interest: number, value: number) =>
  leverage({ principalPaise: BigInt(principal * 100), interestPaise: BigInt(interest * 100), valuePaise: BigInt(value * 100), limitPct: 65 });

describe('leverage', () => {
  it('counts interest, not principal alone', () => {
    const r = at(50_000, 17_828, 76_944);
    expect([r.lentPct, r.leveragePct, r.band]).toEqual([65, 88.2, 'OVER']);
    expect(Number(r.roomPaise) / 100).toBeCloseTo(-17814.4, 1);
  });

  it('names each band', () => {
    expect(at(40_000, 0, 100_000).band).toBe('SAFE');
    expect(at(60_000, 0, 100_000).band).toBe('NEAR');
    expect(at(65_000, 0, 100_000).band).toBe('NEAR');
    expect(at(65_001, 0, 100_000).band).toBe('OVER');
    expect(at(100_000, 0, 100_000).band).toBe('UNDER_WATER');
    expect(at(1, 0, 0).band).toBe('UNKNOWN');
  });
});
