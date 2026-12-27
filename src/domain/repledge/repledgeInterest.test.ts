import { describe, it, expect } from 'vitest';
import { computeRepledgeInterest } from './repledgeInterest';

describe('computeRepledgeInterest', () => {
  it('calculates simple interest correctly for 1 month at 1.5% (150 bp)', () => {
    const res = computeRepledgeInterest({
      principalPaise: 10000000n, // ₹1,00,000
      rateBp: 150, // 1.5% per month
      ratePeriod: 'MONTH',
      interestType: 'SIMPLE',
      openDate: '2026-01-01',
      asOfDate: '2026-01-30', // ~30 days (1 month)
    });

    expect(res.principalOwedPaise).toBe(10000000n);
    expect(res.grossInterestPaise).toBeGreaterThan(0n);
    // At 1.5% on 1,00,000 for 1 month = 1,500 rupees = 150000 paise
    expect(Number(res.grossInterestPaise)).toBeCloseTo(150000, -3);
    expect(res.totalOwedToFinancierPaise).toBe(res.principalOwedPaise + res.interestOwedPaise);
  });

  it('computes spread and marks lossmaking when financier rate > customer rate', () => {
    const res = computeRepledgeInterest({
      principalPaise: 5000000n, // ₹50,000
      rateBp: 200, // 2% financier
      customerInterestRateBp: 150, // 1.5% customer
      interestType: 'SIMPLE',
      openDate: '2026-01-01',
      asOfDate: '2026-02-01',
    });

    expect(res.isLossmaking).toBe(true);
    expect(res.netSpreadPaise).toBeLessThan(0n);
  });

  it('computes positive spread when customer rate > financier rate', () => {
    const res = computeRepledgeInterest({
      principalPaise: 5000000n, // ₹50,000
      rateBp: 125, // 1.25% financier
      customerInterestRateBp: 200, // 2.0% customer
      interestType: 'SIMPLE',
      openDate: '2026-01-01',
      asOfDate: '2026-03-01',
    });

    expect(res.isLossmaking).toBe(false);
    expect(res.netSpreadPaise).toBeGreaterThan(0n);
    expect(res.spreadPercentage).toBeGreaterThan(0);
  });

  it('deducts previous payments accurately', () => {
    const res = computeRepledgeInterest({
      principalPaise: 10000000n,
      rateBp: 150,
      interestType: 'SIMPLE',
      openDate: '2026-01-01',
      asOfDate: '2026-03-01', // ~2 months -> ~₹3,000 interest (300000 paise)
      payments: [
        { date: '2026-02-01', amountPaise: 100000n }, // ₹1,000 paid
      ],
    });

    expect(res.paymentsTotalPaise).toBe(100000n);
    expect(res.interestOwedPaise).toBe(res.grossInterestPaise - 100000n);
  });

  it('generates monthly schedule rows', () => {
    const res = computeRepledgeInterest({
      principalPaise: 10000000n,
      rateBp: 150,
      customerInterestRateBp: 200,
      interestType: 'SIMPLE',
      openDate: '2026-01-01',
      asOfDate: '2026-04-01', // 3 months
    });

    expect(res.schedule.length).toBeGreaterThanOrEqual(3);
    expect(res.schedule[0].monthNo).toBe(1);
    expect(res.schedule[0].netSpreadPaise).toBeGreaterThan(0n);
  });

  it('matches spec example: customer ₹50,000 @ 2% (₹1,000) vs vendor ₹40,000 @ 1.5% (₹600) => margin ₹400/mo', () => {
    const res = computeRepledgeInterest({
      principalPaise: 4000000n, // ₹40,000 vendor loan
      rateBp: 150, // 1.5% vendor
      customerPrincipalPaise: 5000000n, // ₹50,000 customer loan
      customerInterestRateBp: 200, // 2.0% customer
      interestType: 'SIMPLE',
      openDate: '2026-01-01',
      asOfDate: '2026-01-30', // exact 30 inclusive days = 1.0 month
    });

    expect(res.customerGirviEarningsPaise).toBe(100000n); // ₹1,000
    expect(res.grossInterestPaise).toBe(60000n); // ₹600
    expect(res.netSpreadPaise).toBe(40000n); // ₹400 margin
    expect(res.isLossmaking).toBe(false);
  });
});
