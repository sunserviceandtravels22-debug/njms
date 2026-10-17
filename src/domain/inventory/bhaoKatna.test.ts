import { describe, it, expect } from 'vitest';
import { calculateFineWeightMg, convertTouchEquivalentMg, executeBhaoKatna } from './bhaoKatna';

describe('Bhao Katna (Rate-Open Metal Reconciliation) Engine', () => {
  it('correctly calculates pure fine weight for given purity ppt', () => {
    // 10 grams (10000mg) of 22K (916 ppt) = 9160mg fine
    expect(calculateFineWeightMg(10000, 916)).toBe(9160);
    // 15 grams (15000mg) of 18K (750 ppt) = 11250mg fine
    expect(calculateFineWeightMg(15000, 750)).toBe(11250);
    // 10 grams of 24K (1000 ppt) = 10000mg fine
    expect(calculateFineWeightMg(10000, 1000)).toBe(10000);
  });

  it('converts wholesale 750 touch to 830 touch benchmark equivalent weight', () => {
    // 10g at 750 touch has 7500mg fine gold
    // At 830 touch, 7500 / 0.830 = 9036.14mg = 9036mg
    const fineMg = calculateFineWeightMg(10000, 750);
    const convertedMg = convertTouchEquivalentMg(fineMg, 830);
    expect(convertedMg).toBe(9036);
  });

  it('executes batch Bhao Katna rate fixing with PER_GRAM_FINE basis', () => {
    // 2 items: 10g 22K (916) and 10g 18K (750)
    // Agreed 24K fine rate: ₹7,500/g = 750000 paise/g
    const result = executeBhaoKatna({
      agreedRatePaisePerGram: 750000n,
      rateBasis: 'PER_GRAM_FINE',
      targetBenchmarkTouchPpt: 830,
      items: [
        {
          itemId: 'item-1',
          grossWeightMg: 10000,
          netWeightMg: 10000,
          purityPpt: 916,
          currentCostPaise: 6500000n, // ₹65,000 previous
        },
        {
          itemId: 'item-2',
          grossWeightMg: 10000,
          netWeightMg: 10000,
          purityPpt: 750,
          currentCostPaise: 5000000n, // ₹50,000 previous
        },
      ],
    });

    expect(result.totalItems).toBe(2);
    expect(result.totalGrossWeightMg).toBe(20000);
    expect(result.totalNetWeightMg).toBe(20000);
    // item 1 fine = 9160mg, item 2 fine = 7500mg -> total = 16660mg
    expect(result.totalFineWeightMg).toBe(16660);

    // Item 1 revised cost: (9160 * 750000) / 1000 = 68,70,000 paise (₹68,700)
    expect(result.itemResults[0].revisedCostPaise).toBe(6870000n);
    expect(result.itemResults[0].variancePaise).toBe(370000n); // +₹3,700
    expect(result.itemResults[0].targetBenchmarkWeightMg).toBe(11036);

    // Item 2 revised cost: (7500 * 750000) / 1000 = 56,25,000 paise (₹56,250)
    expect(result.itemResults[1].revisedCostPaise).toBe(5625000n);
    expect(result.itemResults[1].variancePaise).toBe(625000n); // +₹6,250

    expect(result.totalPreviousCostPaise).toBe(11500000n);
    expect(result.totalRevisedCostPaise).toBe(12495000n);
    expect(result.totalCostVariancePaise).toBe(995000n);
  });
});
