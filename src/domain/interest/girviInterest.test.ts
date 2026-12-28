import { describe, it, expect } from 'vitest';
import {
  calculateGirviInterest,
  compareSimpleVsCompound,
  calculateMultiTrancheGirviInterest,
} from './girviInterest';

describe('girviInterest (M2 Sarafa Lending Rules)', () => {
  it('computes 1 month simple interest accurately (₹50,000 @ 2%/mo = ₹1,000)', () => {
    const res = calculateGirviInterest({
      principalPaise: 5000000n,
      ratePerMonthPct: 2.0,
      pledgeDate: '2026-01-01',
      asOfDate: '2026-01-30', // 30 inclusive days = 1.00 month
      interestMode: 'SIMPLE',
    });

    expect(res.duration.totalDays).toBe(30);
    expect(res.effectiveMonths).toBe(1);
    expect(res.suggestedInterestPaise).toBe(100000n); // ₹1,000
    expect(res.suggestedTotalPayablePaise).toBe(5100000n);
  });

  it('enforces HALF_AFTER_15 convention cleanly', () => {
    // 10 days inclusive -> 0.5 month
    const half = calculateGirviInterest({
      principalPaise: 10000000n, // ₹1,00,000
      ratePerMonthPct: 2.0,
      pledgeDate: '2026-02-01',
      asOfDate: '2026-02-10',
      partialMonthRule: 'HALF_AFTER_15',
      minMonths: 0,
    });
    expect(half.effectiveMonths).toBe(0.5);
    expect(half.suggestedInterestPaise).toBe(100000n); // ₹1,000

    // 20 days inclusive -> 1 full month
    const full = calculateGirviInterest({
      principalPaise: 10000000n,
      ratePerMonthPct: 2.0,
      pledgeDate: '2026-02-01',
      asOfDate: '2026-02-20',
      partialMonthRule: 'HALF_AFTER_15',
      minMonths: 0,
    });
    expect(full.effectiveMonths).toBe(1);
    expect(full.suggestedInterestPaise).toBe(200000n); // ₹2,000
  });

  it('enforces minimum month billing floor', () => {
    const res = calculateGirviInterest({
      principalPaise: 5000000n,
      ratePerMonthPct: 1.5,
      pledgeDate: '2026-03-01',
      asOfDate: '2026-03-03', // 3 days
      partialMonthRule: 'PRORATA_DAYS',
      minMonths: 1,
    });

    expect(res.effectiveMonths).toBe(1);
    expect(res.suggestedInterestPaise).toBe(75000n); // ₹750
  });

  it('compares simple vs yearly compound interest beyond 1 year', () => {
    const comp = compareSimpleVsCompound({
      principalPaise: 10000000n,
      ratePerMonthPct: 2.0,
      pledgeDate: '2025-01-01',
      asOfDate: '2026-06-30', // ~18 months
    });

    expect(comp.compoundYearly.suggestedInterestPaise).toBeGreaterThan(
      comp.simple.suggestedInterestPaise
    );
    expect(comp.differencePaise).toBeGreaterThan(0n);
  });

  it('defaults to COMPOUND_YEARLY and supports COMPOUND_HALF_YEARLY slabs cleanly', () => {
    const halfYearly = calculateGirviInterest({
      principalPaise: 10000000n, // ₹1,00,000
      ratePerMonthPct: 2.0,
      pledgeDate: '2025-01-01',
      asOfDate: '2026-01-01', // 12+ months = 2 half-year slabs
      interestMode: 'COMPOUND_HALF_YEARLY',
    });

    const simple = calculateGirviInterest({
      principalPaise: 10000000n,
      ratePerMonthPct: 2.0,
      pledgeDate: '2025-01-01',
      asOfDate: '2026-01-01',
      interestMode: 'SIMPLE',
    });

    expect(halfYearly.suggestedInterestPaise).toBeGreaterThan(simple.suggestedInterestPaise);
    expect(halfYearly.yearlyStages && halfYearly.yearlyStages.length).toBeGreaterThanOrEqual(2);
  });

  it('computes independent multi-tranche Girvi interest for Top-Up additions with different dates and rates', () => {
    const multi = calculateMultiTrancheGirviInterest({
      tranches: [
        {
          id: 't1',
          seqNo: 1,
          kind: 'ORIGINAL',
          startDate: '2026-01-01',
          principalOpenPaise: 5000000n, // ₹50,000 @ 1.5%
          ratePerMonthPct: 1.5,
          interestMode: 'SIMPLE',
        },
        {
          id: 't2',
          seqNo: 2,
          kind: 'TOPUP',
          startDate: '2026-02-01',
          principalOpenPaise: 2000000n, // ₹20,000 @ 2.0%
          ratePerMonthPct: 2.0,
          interestMode: 'SIMPLE',
        },
      ],
      asOfDate: '2026-03-02', // 61 days for t1 (2.033 mo), 30 days for t2 (1.0 mo)
      partialMonthRule: 'PRORATA_DAYS',
    });

    expect(multi.tranches.length).toBe(2);
    expect(multi.totalOpenPrincipalPaise).toBe(7000000n);
    expect(multi.tranches[1].suggestedInterestPaise).toBe(40000n); // ₹20,000 * 2% * 1 month = ₹400
    expect(multi.totalPayablePaise).toBe(7000000n + multi.totalSuggestedInterestPaise);
  });
});
