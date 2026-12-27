import { describe, it, expect } from 'vitest';
import { computeOpeningBalanceSummary } from './openingBalance';

describe('M1 Opening Balances & Trial Balance Engine', () => {
  it('matches the exact M1 worked example (Total ₹65,12,160, Capital ₹56,07,660)', () => {
    const result = computeOpeningBalanceSummary({
      cashRupees: 50000,
      bankRupees: 200000,
      stockEntries: [
        {
          metal: 'GOLD',
          netWeightGrams: 480,
          purityPct: 91.6,
          costPerFineGramRupees: 12000,
        },
      ],
      udhariReceivableRupees: 150000,
      girviPrincipalRupees: 800000,
      girviInterestDueRupees: 36000,
      financierLoanRupees: 300000,
      financierInterestDueRupees: 4500,
      supplierCashDueRupees: 0,
      supplierMetalFineGrams: 50,
      supplierMetalRatePerGramRupees: 12000,
    });

    expect(result.stockGoldFineGrams).toBe(439.68);
    expect(result.stockTotalRupees).toBe(5276160);
    expect(result.supplierTotalRupees).toBe(600000);
    expect(result.totalAssetsRupees).toBe(6512160);
    expect(result.ownersCapitalBalancingRupees).toBe(5607660);
    expect(result.trialBalanceTotalRupees).toBe(6512160);
    expect(result.isBalanced).toBe(true);
  });
});
