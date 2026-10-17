/**
 * NJMS Bhao Katna (Rate-Open Metal Reconciliation) Engine
 * Sarafa bullion & wholesale metal rate fixing calculation.
 * 
 * Used for:
 * - Fixing rate on raw gold / bullion received rate-open
 * - Wholesaler Memo-In touch formula conversion (e.g. 750 touch to 830 touch benchmark)
 * - Cost revision batches when gold price is finalized
 */

export type RateBasis = 'PER_GRAM_FINE' | 'PER_GRAM_NET';

export interface BhaoKatnaItemInput {
  itemId: string;
  grossWeightMg: number;
  netWeightMg: number;
  purityPpt: number;
  currentCostPaise?: bigint;
}

export interface BhaoKatnaCalculationInput {
  items: BhaoKatnaItemInput[];
  agreedRatePaisePerGram: bigint; // e.g. 7500000n for ₹75,000/10g = ₹7,500/g
  rateBasis?: RateBasis;          // default: PER_GRAM_FINE
  targetBenchmarkTouchPpt?: number; // e.g. 830 for 22K (83.0%) or 916 for 22K standard
}

export interface BhaoKatnaItemResult {
  itemId: string;
  grossWeightMg: number;
  netWeightMg: number;
  purityPpt: number;
  fineWeightMg: number;
  targetBenchmarkWeightMg?: number;
  previousCostPaise: bigint;
  revisedCostPaise: bigint;
  variancePaise: bigint;
}

export interface BhaoKatnaBatchResult {
  totalItems: number;
  totalGrossWeightMg: number;
  totalNetWeightMg: number;
  totalFineWeightMg: number;
  rateAppliedPaisePerGram: bigint;
  rateBasis: RateBasis;
  totalPreviousCostPaise: bigint;
  totalRevisedCostPaise: bigint;
  totalCostVariancePaise: bigint;
  itemResults: BhaoKatnaItemResult[];
}

/**
 * Computes pure fine weight in milligrams from net weight and purity parts-per-thousand.
 */
export function calculateFineWeightMg(netWeightMg: number, purityPpt: number): number {
  return Math.round((netWeightMg * purityPpt) / 1000);
}

/**
 * Converts metal weight from source touch to target benchmark touch.
 * E.g. 10.0g at 750 touch (7.5g pure) -> 7.5 / 0.830 = 9.036g at 830 touch.
 */
export function convertTouchEquivalentMg(fineWeightMg: number, targetTouchPpt: number): number {
  if (targetTouchPpt <= 0) return 0;
  return Math.round((fineWeightMg * 1000) / targetTouchPpt);
}

/**
 * Calculates batch Bhao Katna rate fixing across items.
 */
export function executeBhaoKatna(input: BhaoKatnaCalculationInput): BhaoKatnaBatchResult {
  const {
    items,
    agreedRatePaisePerGram,
    rateBasis = 'PER_GRAM_FINE',
    targetBenchmarkTouchPpt,
  } = input;

  let totalGrossWeightMg = 0;
  let totalNetWeightMg = 0;
  let totalFineWeightMg = 0;
  let totalPreviousCostPaise = 0n;
  let totalRevisedCostPaise = 0n;

  const itemResults: BhaoKatnaItemResult[] = [];

  for (const item of items) {
    const fineMg = calculateFineWeightMg(item.netWeightMg, item.purityPpt);
    totalGrossWeightMg += item.grossWeightMg;
    totalNetWeightMg += item.netWeightMg;
    totalFineWeightMg += fineMg;

    let targetBenchmarkWeightMg: number | undefined;
    if (targetBenchmarkTouchPpt && targetBenchmarkTouchPpt > 0) {
      targetBenchmarkWeightMg = convertTouchEquivalentMg(fineMg, targetBenchmarkTouchPpt);
    }

    // Cost calculation:
    // If PER_GRAM_FINE: cost = (fineWeightMg * ratePaisePerGram) / 1000
    // If PER_GRAM_NET: cost = (netWeightMg * ratePaisePerGram) / 1000
    const weightForCostMg = rateBasis === 'PER_GRAM_FINE' ? fineMg : item.netWeightMg;
    const revisedCostPaise = (BigInt(weightForCostMg) * agreedRatePaisePerGram) / 1000n;

    const previousCostPaise = item.currentCostPaise ?? 0n;
    const variancePaise = revisedCostPaise - previousCostPaise;

    totalPreviousCostPaise += previousCostPaise;
    totalRevisedCostPaise += revisedCostPaise;

    itemResults.push({
      itemId: item.itemId,
      grossWeightMg: item.grossWeightMg,
      netWeightMg: item.netWeightMg,
      purityPpt: item.purityPpt,
      fineWeightMg: fineMg,
      targetBenchmarkWeightMg,
      previousCostPaise,
      revisedCostPaise,
      variancePaise,
    });
  }

  return {
    totalItems: items.length,
    totalGrossWeightMg,
    totalNetWeightMg,
    totalFineWeightMg,
    rateAppliedPaisePerGram: agreedRatePaisePerGram,
    rateBasis,
    totalPreviousCostPaise,
    totalRevisedCostPaise,
    totalCostVariancePaise: totalRevisedCostPaise - totalPreviousCostPaise,
    itemResults,
  };
}
