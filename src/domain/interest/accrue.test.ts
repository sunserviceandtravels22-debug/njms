// Implements: FR-CRD-04 | Doc: docs/plans/2026-12-29-part3-bills-receipts-khata-calculations.md §5
import { describe, expect, it } from 'vitest';
import { computeCreditInterest, type CreditCompoundingMode } from './creditInterest';

const interest = (compoundingMode: CreditCompoundingMode, payments: Array<{ date: string; amountPaise: bigint }>, interestRule?: string) =>
  computeCreditInterest({
    principalPaise: 10_000_000n, agreementDate: '2024-01-01', promiseDate: '2024-01-01',
    asOfDate: '2025-12-31', gracePeriodDays: 0, chargeInterestIfOverdue: true,
    interestStartTrigger: 'FROM_SALE_DATE', ratePerMonthPct: 2, compoundingMode, payments, interestRule,
  });

const tiny = [{ date: '2024-12-26', amountPaise: 100n }];

describe('udhari compounding does not restart on a payment', () => {
  for (const mode of ['COMPOUND_YEARLY', 'COMPOUND_HALF_YEARLY', 'COMPOUND_MONTHLY'] as const) {
    it(`${mode}: paying one rupee changes the total by about one rupee`, () => {
      const untouched = interest(mode, []).accruedInterestPaise;
      const after = interest(mode, tiny).accruedInterestPaise;
      // the rupee itself, plus the interest it would have earned
      expect(Number(untouched - after)).toBeGreaterThan(0);
      expect(Number(untouched - after)).toBeLessThan(200);
    });
  }

  it('keeps the earlier rule for accounts marked RESTART', () => {
    expect(interest('COMPOUND_YEARLY', tiny, 'RESTART').accruedInterestPaise).toBe(4_882_567n);
  });

  it('charges simple interest the same under both rules', () => {
    expect(interest('SIMPLE', tiny).accruedInterestPaise).toBe(interest('SIMPLE', tiny, 'RESTART').accruedInterestPaise);
  });

  it('charges a paid-down account on the smaller principal', () => {
    const half = [{ date: '2024-12-26', amountPaise: 5_000_000n }];
    expect(interest('COMPOUND_YEARLY', half).accruedInterestPaise).toBeLessThan(interest('COMPOUND_YEARLY', []).accruedInterestPaise);
    expect(interest('COMPOUND_YEARLY', half).accruedInterestPaise).toBeGreaterThan(0n);
  });
});
