// Implements: FR-CSH-01
import { describe, expect, it } from 'vitest';
import { AWAITING, BANK, DRAWER, potBalances, type MoneyRow } from './balances';
import { purposeFrom, purposesFor } from './purposes';
import { groupIndian, plainAmount, rupeesInWords } from '@/domain/inWords';

const row = (id: string, over: Partial<MoneyRow>): MoneyRow => ({
  id,
  date: '2026-12-29',
  direction: 'IN',
  mode: 'CASH',
  amountPaise: 10_000n,
  reversedOfId: null,
  settled: false,
  chargePaise: 0n,
  fundAccountId: null,
  ...over,
});
const closing = (rows: MoneyRow[]) =>
  Object.fromEntries(potBalances(rows, '2026-12-01', '2026-12-31').map((p) => [p.pot, Number(p.closingPaise)]));

describe('where the money is', () => {
  it('counts every entry, not one page of them', () => {
    const many = Array.from({ length: 500 }, (_, i) => row(String(i), {}));
    expect(closing(many)).toEqual({ [DRAWER]: 5_000_000 });
  });

  it('keeps UPI money waiting until it reaches the bank, then counts it once, less charges', () => {
    const upi = row('u', { mode: 'UPI' });
    expect(closing([upi])).toEqual({ [AWAITING]: 10_000 });
    expect(closing([{ ...upi, settled: true, chargePaise: 200n }])).toEqual({ [BANK]: 9_800 });
  });

  it('a bank receipt is already in the bank', () => {
    expect(closing([row('b', { mode: 'BANK' })])).toEqual({ [BANK]: 10_000 });
    expect(closing([row('b', { mode: 'BANK', fundAccountId: 'sbi' })])).toEqual({ sbi: 10_000 });
  });

  it('a reversal takes money back from the pot it went to', () => {
    const upi = row('u', { mode: 'UPI' });
    const back = row('r', { mode: 'UPI', direction: 'OUT', reversedOfId: 'u' });
    expect(closing([upi, back])).toEqual({ [AWAITING]: 0 });
    expect(closing([{ ...upi, settled: true, chargePaise: 200n }, back])).toEqual({ [BANK]: 0 });
  });

  it('carries earlier days into the opening balance', () => {
    const [drawer] = potBalances([row('old', { date: '2026-11-30' }), row('new', { direction: 'OUT', amountPaise: 4_000n })], '2026-12-01', '2026-12-31');
    expect([drawer.openingPaise, drawer.inPaise, drawer.outPaise, drawer.closingPaise]).toEqual([10_000n, 0n, 4_000n, 6_000n]);
  });
});

describe('purposes', () => {
  it('does not offer owner money to staff', () => {
    expect(purposesFor('IN', 'STAFF').map((p) => p.key)).not.toContain('OWNER_IN');
    expect(purposesFor('IN', 'OWNER').map((p) => p.key)).toContain('OWNER_IN');
  });
  it('keeps owner and bank money out of profit', () => {
    expect(purposesFor('OUT', 'OWNER').find((p) => p.key === 'OWNER_OUT')!.profit).toBe('none');
    expect(purposeFrom('EXPENSE', 'OUT').account).toBe('4006');
  });
});

describe('large figures', () => {
  it('groups the Indian way and reads them back', () => {
    expect(groupIndian('111111110.5')).toBe('11,11,11,110.5');
    expect(plainAmount('₹ 0012,34,567.899')).toBe('1234567.89');
    expect(rupeesInWords('123456789')).toBe('Twelve crore thirty four lakh fifty six thousand seven hundred eighty nine rupees');
    expect(rupeesInWords('1000000000')).toBe('One hundred crore rupees');
    expect(rupeesInWords('')).toBe('');
  });
});
