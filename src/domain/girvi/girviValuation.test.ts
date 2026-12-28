import { describe, it, expect } from 'vitest';
import {
  parsePurityToPctAndPpt,
  calculateGirviItemValuation,
  calculateGirviLoanValuation,
  computeGirviDualLtvMeters,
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

  it('uses 35% security deduction as default and computes Dual Actual vs Benchmark LTV Meters', () => {
    // 10g gold * 75% pure * ₹10,000/g = ₹75,000 actual metal value; 35% security -> ₹48,750 max lendable
    const defaultItem = calculateGirviItemValuation({
      metal: 'GOLD',
      grossWeightGrams: 10,
      stoneDeductionGrams: 0,
      purityPct: 75,
      fineRateRupeesPerGram: 10000,
    });
    expect(defaultItem.securityDeductionPct).toBe(35);
    expect(defaultItem.safeLoanValueRupees).toBe(48750);

    const meters = computeGirviDualLtvMeters({
      principalRupees: 40000,
      actualMetalValueRupees: 100000,
      benchmarkMetalValueRupees: 80000,
      securityDeductionPct: 35,
    });
    expect(meters.actualLtvPct).toBe(40);
    expect(meters.benchmarkLtvPct).toBe(50);
    expect(meters.maxLendableAtDefaultRupees).toBe(52000);
    expect(meters.isDangerActual).toBe(false);
  });
});
