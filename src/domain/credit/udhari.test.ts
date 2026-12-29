// Implements: FR-CRD-04 | Doc: docs/plans/2026-12-29-part8-udhari-khata.md §5
import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { splitPayment, type SplitInput } from './allocate';
import { computeCreditInterest, type CreditInterestInput } from '@/domain/interest/creditInterest';
import Breakdown, { breakdownTotals, rowDate } from '@/components/credit/Breakdown';

const rs = (n: number) => BigInt(Math.round(n * 100));
const split = (input: Partial<SplitInput> & Pick<SplitInput, 'choice'>) =>
  splitPayment({ principalDuePaise: rs(10_000), interestDuePaise: rs(500), ...input });
const figures = (input: Parameters<typeof split>[0]) => {
  const r = split(input);
  if (!r.ok) throw new Error(r.error);
  const s = r.split;
  return [s.interestPaise, s.principalPaise, s.advancePaise, s.waivedPaise].map((p) => Number(p) / 100);
};
const refusal = (input: Parameters<typeof split>[0]) => {
  const r = split(input);
  return r.ok ? '' : r.error;
};

describe('how money received is divided', () => {
  it('keeps anything above the dues as advance, never as interest', () => {
    expect(figures({ choice: 'INTEREST_FIRST', amountPaise: rs(15_000) })).toEqual([500, 10_000, 4_500, 0]);
    expect(figures({ choice: 'PRINCIPAL_ONLY', amountPaise: rs(15_000) })).toEqual([500, 10_000, 4_500, 0]);
    expect(figures({ choice: 'CUSTOM_SPLIT', interestPaise: rs(500), principalPaise: rs(12_000) })).toEqual([500, 10_000, 2_000, 0]);
  });

  it('never takes more interest than is due', () => {
    expect(refusal({ choice: 'INTEREST_ONLY', amountPaise: rs(600) })).toContain('Only ₹500 interest is due');
    expect(refusal({ choice: 'INTEREST_ONLY', amountPaise: rs(100), interestDuePaise: 0n })).toContain('No interest is due');
    expect(refusal({ choice: 'CUSTOM_SPLIT', interestPaise: rs(501) })).toContain('Only ₹500');
  });

  it('waives nothing unless asked, and no more than is left', () => {
    expect(figures({ choice: 'CUSTOM_SPLIT', principalPaise: rs(10_000) })).toEqual([0, 10_000, 0, 0]);
    expect(figures({ choice: 'CUSTOM_SPLIT', principalPaise: rs(10_000), waivePaise: rs(500) })).toEqual([0, 10_000, 0, 500]);
    expect(refusal({ choice: 'INTEREST_FIRST', amountPaise: rs(100), waivePaise: rs(500) })).toContain('left to waive');
    expect(refusal({ choice: 'INTEREST_FIRST' })).toContain('Enter the amount');
  });
});

const base: CreditInterestInput = {
  principalPaise: rs(100_000),
  agreementDate: '2025-01-01',
  promiseDate: '2025-02-01',
  asOfDate: '2026-12-29',
  chargeInterestIfOverdue: true,
  ratePerMonthPct: 2,
  compoundingMode: 'SIMPLE',
};
const paid = (date: string, principal: number, interest: number, extra = {}) => ({
  date,
  amountPaise: rs(principal + interest),
  principalPaidPaise: rs(principal),
  interestPaidPaise: rs(interest),
  ...extra,
});
const sum = (list: bigint[]) => list.reduce((a, b) => a + b, 0n);
const addsUp = (r: ReturnType<typeof computeCreditInterest>) => {
  expect(sum(r.periodBreakdown.map((x) => x.interestAccruedPaise))).toBe(r.suggestedTotalInterestPaise);
  const [given, charged, ...rest] = breakdownTotals(r).map((l) => l.paise);
  expect(given + charged - rest.reduce((a, b) => a + b, 0)).toBe(Number(r.totalOutstandingPayablePaise));
};

describe('the breakdown', () => {
  const everyKind: CreditInterestInput = {
    ...base,
    asOfDate: '2026-12-29',
    earlierTerms: [{ until: '2025-09-01', chargeInterestIfOverdue: true, ratePerMonthPct: 1, compoundingMode: 'SIMPLE', promiseDate: '2025-02-01' }],
    payments: [paid('2025-08-01', 20_000, 1_000), { date: '2026-06-01', amountPaise: rs(5_000), principalPaidPaise: rs(5_000), interestPaidPaise: 0n, paymentType: 'RECOVERY' }],
    writtenOff: { date: '2026-03-01' },
  };

  it('shows every kind of line, with columns that add up', () => {
    const r = computeCreditInterest(everyKind);
    expect(new Set(r.periodBreakdown.map((x) => x.rowType))).toEqual(new Set(['OPENING', 'INTEREST_ACCRUAL', 'PAYMENT', 'TERMS', 'WRITE_OFF']));
    expect(r.totalOutstandingPayablePaise).toBe(0n);
    expect(r.recoveredPaise).toBe(rs(5_000));
    addsUp(r);
    addsUp(computeCreditInterest({ ...base, payments: [paid('2025-08-01', 7_933.33, 12_066.67)] }));
    addsUp(computeCreditInterest({ ...base, compoundingMode: 'COMPOUND_YEARLY' }));
    addsUp(computeCreditInterest({ ...base, interestRule: 'RESTART', compoundingMode: 'COMPOUND_HALF_YEARLY' }));
  });

  it('draws every line, including the ones with no start date (the tab used to crash)', () => {
    for (const input of [everyKind, base, { ...base, chargeInterestIfOverdue: false }, { ...base, closedUnpaid: true }]) {
      const statement = computeCreditInterest(input);
      const html = renderToStaticMarkup(React.createElement(Breakdown, { statement, asOf: '2026-12-29' }));
      expect(html).toContain('Udhari given');
      expect(html).not.toContain('NaN');
    }
    expect(rowDate({ date: '2025-01-01' })).toBe('1 Jan 2025');
    expect(rowDate({ fromDate: '2025-01-01', date: '2025-02-01' })).toBe('1 Jan 2025 to 1 Feb 2025');
  });

  it('shows compound arithmetic that can be checked by hand', () => {
    const r = computeCreditInterest({ ...base, compoundingMode: 'COMPOUND_YEARLY' });
    const line = r.periodBreakdown.find((x) => x.rowType === 'INTEREST_ACCRUAL')!.formulaText;
    expect(line).toContain('₹1,00,000.00 × 2% × 360 days ÷ 30 = ₹24,000.00');
    expect(line).toContain('interest added');
  });

  it('says why no interest is running yet', () => {
    expect(computeCreditInterest({ ...base, asOfDate: '2025-01-15' }).interestNote).toContain('No interest until 8 Feb 2025');
    expect(computeCreditInterest({ ...base, chargeInterestIfOverdue: false }).interestNote).toBe('No interest on this udhari.');
  });
});

describe('changing terms', () => {
  const before = { until: '2026-12-29', chargeInterestIfOverdue: true, ratePerMonthPct: 2, compoundingMode: 'SIMPLE' as const, promiseDate: '2025-02-01' };

  it('a new rate leaves the days already gone as they were', () => {
    const old = computeCreditInterest(base);
    const sameDay = computeCreditInterest({ ...base, ratePerMonthPct: 10, earlierTerms: [before] });
    expect(sameDay.accruedInterestPaise).toBe(old.accruedInterestPaise);
    const later = computeCreditInterest({ ...base, ratePerMonthPct: 10, earlierTerms: [before], asOfDate: '2027-01-28' });
    expect(later.accruedInterestPaise - old.accruedInterestPaise).toBe(rs(10_000)); // 30 days at 10%
  });

  it('turning interest on charges only from that day', () => {
    const r = computeCreditInterest({ ...base, asOfDate: '2027-01-28', earlierTerms: [{ ...before, chargeInterestIfOverdue: false }] });
    expect(r.accruedInterestPaise).toBe(rs(2_000));
  });

  it('more time given after interest began does not undo it', () => {
    const r = computeCreditInterest({ ...base, promiseDate: '2027-06-01', earlierTerms: [before] });
    expect(r.accruedInterestPaise).toBe(computeCreditInterest(base).accruedInterestPaise);
  });
});
