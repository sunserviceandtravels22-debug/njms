// Implements: FR-POS-04
import { describe, expect, it } from 'vitest';
import { splitInclusiveGst } from './inclusiveGst';

describe('splitInclusiveGst', () => {
  it('takes 3% out of an inclusive price', () => {
    expect(splitInclusiveGst(10_300_000n, 300)).toEqual({
      taxablePaise: 10_000_000n,
      gstPaise: 300_000n,
      cgstPaise: 150_000n,
      sgstPaise: 150_000n,
    });
  });
  it('adds back to the price when it does not divide evenly', () => {
    const r = splitInclusiveGst(7_000_001n, 300);
    expect(r.taxablePaise + r.cgstPaise + r.sgstPaise).toBe(7_000_001n);
  });
  it('charges nothing at zero rate', () => {
    expect(splitInclusiveGst(500n, 0).gstPaise).toBe(0n);
  });
});
