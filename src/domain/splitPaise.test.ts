// Implements: FR-VGR-01
import { describe, expect, it } from 'vitest';
import { splitPaise } from './splitPaise';

describe('splitPaise', () => {
  it('splits by weight and adds up to the total', () => {
    expect(splitPaise(100n, [1n, 1n, 1n])).toEqual([33n, 33n, 34n]);
    expect(splitPaise(9_000_000n, [5_000_000n, 1_000_000n])).toEqual([7_500_000n, 1_500_000n]);
    expect(splitPaise(100n, [0n, 0n])).toEqual([50n, 50n]);
  });
});
