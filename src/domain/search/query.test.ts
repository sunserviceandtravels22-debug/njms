// Implements: FR-SRC-01 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §8
import { describe, expect, it } from 'vitest';
import { closeness, parseQuery } from './query';

describe('parseQuery', () => {
  it('reads a phone number however it is written', () => {
    for (const q of ['9876543210', '+91 98765 43210', '098765-43210']) expect(parseQuery(q).phone).toBe('9876543210');
  });

  it('keeps words apart and leaves bill numbers alone', () => {
    expect(parseQuery(' Devi  Sunita ').words).toEqual(['Devi', 'Sunita']);
    expect(parseQuery('GRV-2026-0001').phone).toBeNull();
  });

  it('finds a spelling slip', () => {
    expect(closeness('ramseh', 'Ramesh Sharma')).toBeLessThanOrEqual(2);
    expect(closeness('mohan', 'Sunita Devi')).toBeGreaterThan(2);
  });
});
