import { describe, it, expect } from 'vitest';
import {
  computeElapsedDuration,
  applyPartialMonthRule,
  calculateGirviInterest,
  compareSimpleVsCompound,
} from './girviInterest';

describe('Girvi Interest Engine', () => {
  describe('computeElapsedDuration', () => {
    it('calculates duration for same day pledge', () => {
      const duration = computeElapsedDuration('2026-01-01', '2026-01-01');
      expect(duration.totalDays).toBe(1); // inclusive
      expect(duration.fullMonths30).toBe(0);
      expect(duration.remainingDays).toBe(1);
    });

    it('calculates exact 30-day month', () => {
      // 2026-01-01 to 2026-01-30 is 30 days inclusive
      const duration = computeElapsedDuration('2026-01-01', '2026-01-30');
      expect(duration.totalDays).toBe(30);
      expect(duration.fullMonths30).toBe(1);
      expect(duration.remainingDays).toBe(0);
    });

    it('calculates multi-year duration', () => {
      // 2024-01-01 to 2026-01-01 = 732 days
      const duration = computeElapsedDuration('2024-01-01', '2026-01-01');
      expect(duration.fullYears).toBe(2);
      expect(duration.totalDays).toBeGreaterThan(700);
      expect(duration.elapsedText).toContain('2 yrs');
    });
  });

  describe('applyPartialMonthRule', () => {
    it('applies PRORATA_DAYS rule correctly', () => {
      // 1 month and 15 days = 1.5 months
      const months = applyPartialMonthRule(1, 15, 'PRORATA_DAYS');
      expect(months).toBe(1.5);
    });

    it('applies ROUND_UP_MONTH rule correctly', () => {
      // 1 month and 1 day = 2 months
      const months = applyPartialMonthRule(1, 1, 'ROUND_UP_MONTH');
      expect(months).toBe(2);
    });

    it('applies GRACE_5_DAYS_SLAB rule correctly', () => {
      // <= 5 days drops the fractional month
      expect(applyPartialMonthRule(1, 4, 'GRACE_5_DAYS_SLAB')).toBe(1);
      // > 5 days rounds up to next month
      expect(applyPartialMonthRule(1, 6, 'GRACE_5_DAYS_SLAB')).toBe(2);
    });
  });

  describe('calculateGirviInterest', () => {
    it('calculates simple interest on ₹1,00,000 at 2% for 1 month', () => {
      // Principal = 1,00,000 rupees = 10,000,000 paise
      // Rate = 2% per month
      // 1 month = ₹2,000 interest = 200,000 paise
      const res = calculateGirviInterest({
        principalPaise: 10000000n,
        ratePerMonthPct: 2.0,
        pledgeDate: '2026-01-01',
        asOfDate: '2026-01-30', // exactly 30 days = 1 month
        interestMode: 'SIMPLE',
      });

      expect(res.effectiveMonths).toBe(1);
      expect(res.suggestedInterestPaise).toBe(200000n); // ₹2,000
      expect(res.suggestedTotalPayablePaise).toBe(10200000n); // ₹1,02,000
      expect(res.isCustomOverridden).toBe(false);
    });

    it('calculates annual compounding for 1 year and 2 months at 2% per month', () => {
      // Principal = ₹1,00,000
      // 2% per month = 24% annual
      // Year 1 interest: ₹1,00,000 * 24% = ₹24,000. Balance = ₹1,24,000.
      // Next 2 months: ₹1,24,000 * 2% * 2 = ₹4,960.
      // Total Compound Interest = ₹24,000 + ₹4,960 = ₹28,960 (2,896,000 paise)
      // vs Simple Interest: ₹1,00,000 * 2% * 14 = ₹28,000 (2,800,000 paise)
      const res = calculateGirviInterest({
        principalPaise: 10000000n,
        ratePerMonthPct: 2.0,
        pledgeDate: '2025-01-01',
        asOfDate: '2026-02-23', // 14 months = 420 days
        interestMode: 'COMPOUND_YEARLY',
        partialMonthRule: 'PRORATA_DAYS',
      });

      expect(res.yearlyStages?.length).toBe(1);
      expect(res.yearlyStages?.[0].openingPrincipalPaise).toBe(10000000n);
      expect(res.yearlyStages?.[0].interestAccruedPaise).toBe(2400000n);
      expect(res.yearlyStages?.[0].closingBalancePaise).toBe(12400000n);
      // suggested total should be higher than simple
      expect(res.suggestedInterestPaise).toBeGreaterThan(2800000n);
    });

    it('enforces minimum 1 month charge if pledged for only 5 days', () => {
      const res = calculateGirviInterest({
        principalPaise: 10000000n,
        ratePerMonthPct: 2.0,
        pledgeDate: '2026-01-01',
        asOfDate: '2026-01-05', // 5 days
        minMonths: 1,
      });

      expect(res.effectiveMonths).toBe(1);
      expect(res.suggestedInterestPaise).toBe(200000n); // minimum 1 month charge
    });

    it('respects custom negotiated agreed interest override', () => {
      const res = calculateGirviInterest({
        principalPaise: 10000000n,
        ratePerMonthPct: 2.0,
        pledgeDate: '2026-01-01',
        asOfDate: '2026-01-30',
        interestMode: 'SIMPLE',
        customAgreedInterestPaise: 150000n, // Discounted to ₹1,500
      });

      expect(res.suggestedInterestPaise).toBe(200000n);
      expect(res.customInterestPaise).toBe(150000n);
      expect(res.customTotalPayablePaise).toBe(10150000n);
      expect(res.isCustomOverridden).toBe(true);
      expect(res.variancePaise).toBe(-50000n); // ₹500 discount
    });
  });

  describe('compareSimpleVsCompound', () => {
    it('compares simple vs compound and provides accurate delta', () => {
      const comp = compareSimpleVsCompound({
        principalPaise: 10000000n,
        ratePerMonthPct: 2.0,
        pledgeDate: '2024-01-01',
        asOfDate: '2026-01-01', // 2 years = 24 months
      });

      expect(comp.compoundYearly.suggestedInterestPaise).toBeGreaterThan(
        comp.simple.suggestedInterestPaise
      );
      expect(comp.differencePaise).toBeGreaterThan(0n);
    });
  });
});
