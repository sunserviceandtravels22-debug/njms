import { describe, it, expect } from 'vitest';
import { computeCreditInterest } from './creditInterest';

describe('computeCreditInterest', () => {
  it('charges 0% interest if within promise date and grace period (INTEREST_FREE_IF_ON_TIME)', () => {
    const res = computeCreditInterest({
      principalPaise: 5000000n, // ₹50,000
      agreementDate: '2026-01-01',
      promiseDate: '2026-01-31',
      asOfDate: '2026-02-05', // 5 days after promise date, within 7-day grace
      gracePeriodDays: 7,
      interestPolicy: 'INTEREST_FREE_IF_ON_TIME',
      ratePerMonthPct: 1.5,
    });

    expect(res.isOverdue).toBe(false);
    expect(res.daysOverdue).toBe(0);
    expect(res.accruedInterestPaise).toBe(0n);
    expect(res.outstandingPrincipalPaise).toBe(5000000n);
  });

  it('charges interest only on overdue days once past grace period under INTEREST_FREE_IF_ON_TIME', () => {
    const res = computeCreditInterest({
      principalPaise: 10000000n, // ₹1,00,000
      agreementDate: '2026-01-01',
      promiseDate: '2026-01-31',
      asOfDate: '2026-03-02', // 30 days past promise date
      gracePeriodDays: 7,
      interestPolicy: 'INTEREST_FREE_IF_ON_TIME',
      ratePerMonthPct: 1.5,
    });

    expect(res.isOverdue).toBe(true);
    expect(res.daysOverdue).toBe(30);
    expect(res.interestAccrualDays).toBe(30); // 1 month
    // 1.5% on 1,00,000 for 1 month = 1,500 rupees = 150000 paise
    expect(Number(res.accruedInterestPaise)).toBeCloseTo(150000, -2);
  });

  it('charges retroactive interest from sale date under RETROACTIVE_FROM_SALE_DATE when overdue', () => {
    const res = computeCreditInterest({
      principalPaise: 10000000n, // ₹1,00,000
      agreementDate: '2026-01-01',
      promiseDate: '2026-01-31',
      asOfDate: '2026-03-02', // ~60 days since agreement
      gracePeriodDays: 7,
      interestPolicy: 'RETROACTIVE_FROM_SALE_DATE',
      ratePerMonthPct: 1.5,
    });

    expect(res.isOverdue).toBe(true);
    expect(res.daysSinceAgreement).toBe(60);
    expect(res.interestAccrualDays).toBe(60); // 2 months
    // 1.5% * 2 months on 1,00,000 = 3,000 rupees = 300000 paise
    expect(Number(res.accruedInterestPaise)).toBeCloseTo(300000, -3);
  });

  it('allocates part-payments under INTEREST_FIRST in Jamabandi schedule', () => {
    const res = computeCreditInterest({
      principalPaise: 5000000n, // ₹50,000
      agreementDate: '2026-01-01',
      promiseDate: '2026-01-31',
      asOfDate: '2026-03-02', // 1 month overdue at 2% = ₹1,000 interest (100000 paise)
      gracePeriodDays: 0,
      interestPolicy: 'INTEREST_FREE_IF_ON_TIME',
      ratePerMonthPct: 2.0,
      allocationOrder: 'INTEREST_FIRST',
      payments: [
        { date: '2026-03-02', amountPaise: 1100000n }, // ₹11,000 paid
      ],
    });

    // ₹1,000 paid to interest, ₹10,000 paid to principal
    expect(res.totalPaidInterestPaise).toBeGreaterThanOrEqual(90000n);
    expect(res.outstandingPrincipalPaise).toBeLessThan(5000000n);
    expect(res.schedule.length).toBe(2);
  });
});
