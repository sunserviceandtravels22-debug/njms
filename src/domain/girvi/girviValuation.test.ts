import { describe, it, expect } from 'vitest';
import {
  parsePurityToPctAndPpt,
  calculateGirviItemValuation,
  calculateGirviLoanValuation,
} from './girviValuation';

describe('Girvi Valuation & Security Formula Engine', () => {
  it('computes exact user formula: 10g gold at 75% (-25% impurity), ₹13,000/g, -25% security = ₹73,125', () => {
    const result = calculateGirviItemValuation({
      metal: 'GOLD',
      grossWeightGrams: 10,
      stoneDeductionGrams: 0,
      purityPct: 75,
      fineRateRupeesPerGram: 13000,
      securityDeductionPct: 25,
    });

    expect(result.netWeightGrams).toBe(10);
    expect(result.purityPct).toBe(75);
    expect(result.impurityDeductionPct).toBe(25);
    expect(result.actualPureMetalGrams).toBe(7.5);
    expect(result.fullMetalValueRupees).toBe(97500);
    expect(result.loanAt25SecurityRupees).toBe(73125);
    expect(result.securityMargin25Rupees).toBe(24375);
    expect(result.loanAt50SecurityRupees).toBe(48750);
    expect(result.securityMargin50Rupees).toBe(48750);
    expect(result.safeLoanValueRupees).toBe(73125);
  });

  it('handles 50% security deduction and stone deduction cleanly', () => {
    const result = calculateGirviItemValuation({
      metal: 'GOLD',
      grossWeightGrams: 12,
      stoneDeductionGrams: 2,
      purityPct: 75,
      fineRateRupeesPerGram: 13000,
      securityDeductionPct: 50,
    });

    expect(result.netWeightGrams).toBe(10);
    expect(result.actualPureMetalGrams).toBe(7.5);
    expect(result.fullMetalValueRupees).toBe(97500);
    expect(result.safeLoanValueRupees).toBe(48750);
  });

  it('aggregates mixed gold and silver ornaments in a single pledge', () => {
    const summary = calculateGirviLoanValuation(
      [
        {
          metal: 'GOLD',
          grossWeightGrams: 10,
          stoneDeductionGrams: 0,
          purityPct: 75,
          fineRateRupeesPerGram: 13000,
        },
        {
          metal: 'SILVER',
          grossWeightGrams: 100,
          stoneDeductionGrams: 0,
          purityPct: 70,
          fineRateRupeesPerGram: 100,
        },
      ],
      25
    );

    expect(summary.totalPureGoldGrams).toBe(7.5);
    expect(summary.totalPureSilverGrams).toBe(70);
    expect(summary.goldMetalValueRupees).toBe(97500);
    expect(summary.silverMetalValueRupees).toBe(7000);
    expect(summary.totalMetalValueRupees).toBe(104500);
    expect(summary.loanAt25SecurityRupees).toBe(78375);
    expect(summary.loanAt50SecurityRupees).toBe(52250);
  });

  it('parses percentage, karat, and ppt purity formats accurately', () => {
    expect(parsePurityToPctAndPpt('75%', 'GOLD').purityPct).toBe(75);
    expect(parsePurityToPctAndPpt('75%', 'GOLD').purityPpt).toBe(750);
    expect(parsePurityToPctAndPpt('18K (750)', 'GOLD').purityPct).toBe(75);
    expect(parsePurityToPctAndPpt('22K (916)', 'GOLD').purityPct).toBe(91.6);
    expect(parsePurityToPctAndPpt('24K (999)', 'GOLD').purityPpt).toBe(999);
    expect(parsePurityToPctAndPpt('925 Silver', 'SILVER').purityPct).toBe(92.5);
    expect(parsePurityToPctAndPpt('80% Touch', 'SILVER').purityPct).toBe(80);
  });
});
