import { describe, it, expect } from 'vitest';
import { calculateGirviInterest, compareSimpleVsCompound } from './girviInterest';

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
});
