// Implements: FR-CUS-06
import { describe, expect, it } from 'vitest';
import { customerLinks } from './customerMerge';

describe('customerLinks', () => {
  it('covers the tables that hold money, girvi and goods', () => {
    const models = customerLinks().map((l) => l.model);
    for (const m of ['Sale', 'GirviLoan', 'CustomerCredit', 'JangadVoucher', 'CustomOrder', 'OldGoldVoucher', 'CustomerMetalCredit']) {
      expect(models).toContain(m);
    }
  });
});
