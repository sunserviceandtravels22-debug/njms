import { roundHalfUp } from '../money';

export interface OpeningStockEntryInput {
  metal: 'GOLD' | 'SILVER';
  netWeightGrams: number;
  purityPct: number;
  costPerFineGramRupees: number;
}

export interface OpeningBalancesInput {
  cashRupees: number;
  bankRupees: number;
  stockEntries: OpeningStockEntryInput[];
  udhariReceivableRupees: number;
  girviPrincipalRupees: number;
  girviInterestDueRupees: number;
  financierLoanRupees: number;
  financierInterestDueRupees: number;
  supplierCashDueRupees: number;
  supplierMetalFineGrams: number;
  supplierMetalRatePerGramRupees: number;
}

export interface OpeningBalanceSummary {
  totalAssetsRupees: number;
  totalLiabilitiesRupees: number;
  ownersCapitalBalancingRupees: number;
  stockTotalRupees: number;
  stockGoldFineGrams: number;
  stockSilverFineGrams: number;
  supplierTotalRupees: number;
  trialBalanceTotalRupees: number;
  isBalanced: boolean;
}

/**
 * Pure M1 Opening Balances Calculator (no P&L, no GST, no day cash movement).
 * Computes Owner's Capital as the exact balancing figure: Assets - Liabilities.
 */
export function computeOpeningBalanceSummary(
  input: OpeningBalancesInput
): OpeningBalanceSummary {
  let stockTotalRupees = 0;
  let stockGoldFineGrams = 0;
  let stockSilverFineGrams = 0;

  for (const s of input.stockEntries) {
    const fineGrams = Math.round(((s.netWeightGrams * s.purityPct) / 100) * 1000) / 1000;
    const val = roundHalfUp(fineGrams * s.costPerFineGramRupees);
    stockTotalRupees += val;
    if (s.metal === 'SILVER') {
      stockSilverFineGrams += fineGrams;
    } else {
      stockGoldFineGrams += fineGrams;
    }
  }

  stockGoldFineGrams = Math.round(stockGoldFineGrams * 1000) / 1000;
  stockSilverFineGrams = Math.round(stockSilverFineGrams * 1000) / 1000;

  const supplierMetalRupees = roundHalfUp(
    (input.supplierMetalFineGrams || 0) * (input.supplierMetalRatePerGramRupees || 0)
  );
  const supplierTotalRupees = roundHalfUp(
    (input.supplierCashDueRupees || 0) + supplierMetalRupees
  );

  const totalAssetsRupees = roundHalfUp(
    (input.cashRupees || 0) +
      (input.bankRupees || 0) +
      stockTotalRupees +
      (input.udhariReceivableRupees || 0) +
      (input.girviPrincipalRupees || 0) +
      (input.girviInterestDueRupees || 0)
  );

  const totalLiabilitiesRupees = roundHalfUp(
    (input.financierLoanRupees || 0) +
      (input.financierInterestDueRupees || 0) +
      supplierTotalRupees
  );

  const ownersCapitalBalancingRupees = totalAssetsRupees - totalLiabilitiesRupees;
  const trialBalanceTotalRupees = totalAssetsRupees;

  return {
    totalAssetsRupees,
    totalLiabilitiesRupees,
    ownersCapitalBalancingRupees,
    stockTotalRupees,
    stockGoldFineGrams,
    stockSilverFineGrams,
    supplierTotalRupees,
    trialBalanceTotalRupees,
    isBalanced: totalAssetsRupees === totalLiabilitiesRupees + ownersCapitalBalancingRupees,
  };
}
