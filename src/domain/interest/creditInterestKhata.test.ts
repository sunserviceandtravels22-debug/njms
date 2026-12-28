import { describe, it, expect } from 'vitest';
import { computeCreditInterest } from './creditInterest';

describe('Khata 360° Running-Balance Interest Engine', () => {
  it('defaults to Interest OFF (0%) when chargeInterestIfOverdue is false', () => {
    const res = computeCreditInterest({
      principalPaise: 10000000n, // ₹1,00,000
      agreementDate: '2026-01-01',
      promiseDate: '2026-02-01',
      asOfDate: '2026-06-01',
      chargeInterestIfOverdue: false,
      ratePerMonthPct: 2.0,
    });

    expect(res.interestEnabled).toBe(false);
    expect(res.accruedInterestPaise).toBe(0n);
    expect(res.outstandingPrincipalPaise).toBe(10000000n);
    expect(res.totalOutstandingPayablePaise).toBe(10000000n);
  });

  it('calculates interest only after promiseDate + gracePeriod when trigger is AFTER_PROMISE_DATE', () => {
    const res = computeCreditInterest({
      principalPaise: 10000000n, // ₹1,00,000
      agreementDate: '2026-01-01',
      promiseDate: '2026-02-01',
      gracePeriodDays: 0,
      asOfDate: '2026-03-03', // 30 days after Feb 1
      chargeInterestIfOverdue: true,
      interestStartTrigger: 'AFTER_PROMISE_DATE',
      ratePerMonthPct: 2.0,
      compoundingMode: 'SIMPLE',
    });

    expect(res.interestEnabled).toBe(true);
    expect(res.accruedInterestPaise).toBe(200000n); // ₹2,000 (1 month @ 2%)
    expect(res.totalOutstandingPayablePaise).toBe(10200000n);
    expect(res.periodBreakdown.some((r) => r.rowType === 'INTEREST_ACCRUAL')).toBe(true);
  });

  it('recalculates subsequent interest strictly on REDUCED Principal after a partial principal payment', () => {
    // ₹1,00,000 @ 2%/mo starting Jan 1.
    // On Jan 31 (30 days): interest accrued = ₹2,000. Customer pays ₹50,000 PRINCIPAL_ONLY.
    // Remaining Principal becomes ₹50,000.
    // Over next 30 days (Jan 31 -> Mar 2): interest on ₹50,000 @ 2% = ₹1,000!
    // Total Suggested Interest = ₹2,000 + ₹1,000 = ₹3,000.
    const res = computeCreditInterest({
      principalPaise: 10000000n, // ₹1,00,000
      agreementDate: '2026-01-01',
      promiseDate: '2026-01-01',
      gracePeriodDays: 0,
      asOfDate: '2026-03-02',
      chargeInterestIfOverdue: true,
      interestStartTrigger: 'FROM_SALE_DATE',
      ratePerMonthPct: 2.0,
      compoundingMode: 'SIMPLE',
      payments: [
        {
          date: '2026-01-31',
          amountPaise: 5000000n,
          principalPaidPaise: 5000000n,
          interestPaidPaise: 0n,
          paymentType: 'PRINCIPAL_ONLY',
        },
      ],
    });

    expect(res.outstandingPrincipalPaise).toBe(5000000n); // ₹50,000 left
    expect(res.accruedInterestPaise).toBe(300000n); // ₹3,000 (₹2,000 + ₹1,000)
    expect(res.totalOutstandingPayablePaise).toBe(5300000n); // ₹53,000
  });

  it('tracks CUSTOM_SPLIT agreed settlement and interest waivers cleanly', () => {
    const res = computeCreditInterest({
      principalPaise: 5000000n, // ₹50,000
      agreementDate: '2026-01-01',
      promiseDate: '2026-01-01',
      gracePeriodDays: 0,
      asOfDate: '2026-01-31', // 30 days -> ₹1,000 suggested interest
      chargeInterestIfOverdue: true,
      interestStartTrigger: 'FROM_SALE_DATE',
      ratePerMonthPct: 2.0,
      payments: [
        {
          date: '2026-01-31',
          amountPaise: 5060000n,
          principalPaidPaise: 5000000n,
          interestPaidPaise: 60000n, // Agreed ₹600 instead of ₹1,000
          waivedInterestPaise: 40000n, // ₹400 waived
          paymentType: 'CUSTOM_SPLIT',
          settlementNote: 'Owner agreed ₹600 interest discount closure',
        },
      ],
    });

    expect(res.outstandingPrincipalPaise).toBe(0n);
    expect(res.accruedInterestPaise).toBe(0n);
    expect(res.totalWaivedInterestPaise).toBe(40000n);
    expect(res.totalOutstandingPayablePaise).toBe(0n);
  });

  it('supports CUSTOM_START_DATE trigger cleanly', () => {
    const res = computeCreditInterest({
      principalPaise: 6000000n, // ₹60,000
      agreementDate: '2026-01-01',
      promiseDate: '2026-01-15',
      customInterestStartDate: '2026-02-01',
      gracePeriodDays: 0,
      asOfDate: '2026-03-03', // 30 days from Feb 1
      chargeInterestIfOverdue: true,
      interestStartTrigger: 'CUSTOM_START_DATE',
      ratePerMonthPct: 1.5,
      compoundingMode: 'SIMPLE',
    });

    expect(res.effectiveStartDate?.startsWith('2026-02-01')).toBe(true);
    expect(res.accruedInterestPaise).toBe(90000n); // ₹900
  });
});
