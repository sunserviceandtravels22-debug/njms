import { roundHalfUp } from '../money';

export type GirviMetal = 'GOLD' | 'SILVER';

export interface ParsedPurity {
  purityPct: number; // e.g., 75 for 75%, 91.6 for 22K
  minusPct: number;  // e.g., 25 for 75% pure
  purityPpt: number; // e.g., 750 for 75%, 916 for 22K
  label: string;
}

const KARAT_TO_PPT: Record<number, number> = {
  24: 999,
  23: 958,
  22: 916,
  21: 875,
  20: 833,
  18: 750,
  14: 585,
  12: 500,
  10: 417,
  9: 375,
};

/**
 * Parses a purity string or number (e.g. "75%", "18K (750)", "22K", "916", "925 Silver", "83.3")
 * into consistent percentage (0..100), minus/impurity percentage, and parts-per-thousand (0..1000).
 */
export function parsePurityToPctAndPpt(
  purityInput: string | number | undefined | null,
  metal: GirviMetal = 'GOLD'
): ParsedPurity {
  const defaultPpt = metal === 'SILVER' ? 925 : 916;

  if (typeof purityInput === 'number' && !isNaN(purityInput) && isFinite(purityInput)) {
    const pct = purityInput > 100 ? Math.min(100, purityInput / 10) : Math.max(0, Math.min(100, purityInput));
    const ppt = Math.round(pct * 10);
    const minus = Math.round((100 - pct) * 100) / 100;
    return {
      purityPct: Math.round(pct * 100) / 100,
      minusPct: minus,
      purityPpt: ppt,
      label: `${Math.round(pct * 100) / 100}%`,
    };
  }

  const raw = (purityInput ?? '').toString().trim();
  if (!raw) {
    const pct = defaultPpt / 10;
    return {
      purityPct: pct,
      minusPct: Math.round((100 - pct) * 100) / 100,
      purityPpt: defaultPpt,
      label: metal === 'SILVER' ? '925 Silver' : '22K (916)',
    };
  }

  const upper = raw.toUpperCase();

  // 1. Check explicit percentage e.g. "75%", "91.6%", "100%", "83.5% Touch"
  const pctMatch = upper.match(/(\d+(?:\.\d+)?)\s*%/);
  if (pctMatch) {
    const pct = Math.max(0, Math.min(100, parseFloat(pctMatch[1])));
    return {
      purityPct: Math.round(pct * 100) / 100,
      minusPct: Math.round((100 - pct) * 100) / 100,
      purityPpt: Math.round(pct * 10),
      label: raw,
    };
  }

  // 2. Check explicit 3-4 digit PPT inside string, e.g. "22K (916)", "18K (750)", "925 Silver", "999", "1000"
  const pptMatch = upper.match(/\b(1000|[1-9]\d{2})\b/);
  if (pptMatch) {
    const ppt = Math.max(0, Math.min(1000, parseInt(pptMatch[1], 10)));
    const pct = Math.round((ppt / 10) * 100) / 100;
    return {
      purityPct: pct,
      minusPct: Math.round((100 - pct) * 100) / 100,
      purityPpt: ppt,
      label: raw,
    };
  }

  // 3. Check Karat notation e.g. "24K", "22K", "18K", "14K"
  const karatMatch = upper.match(/(\d{1,2})\s*K\b/);
  if (karatMatch) {
    const k = parseInt(karatMatch[1], 10);
    const ppt = KARAT_TO_PPT[k] ?? Math.round((k / 24) * 1000);
    const pct = Math.round((ppt / 10) * 100) / 100;
    return {
      purityPct: pct,
      minusPct: Math.round((100 - pct) * 100) / 100,
      purityPpt: ppt,
      label: raw,
    };
  }

  // 4. Plain number e.g. "75" -> 75%, "916" -> 91.6%
  const numMatch = upper.match(/^(\d+(?:\.\d+)?)$/);
  if (numMatch) {
    const val = parseFloat(numMatch[1]);
    const pct = val > 100 ? Math.min(100, val / 10) : Math.max(0, Math.min(100, val));
    return {
      purityPct: Math.round(pct * 100) / 100,
      minusPct: Math.round((100 - pct) * 100) / 100,
      purityPpt: Math.round(pct * 10),
      label: `${Math.round(pct * 100) / 100}%`,
    };
  }

  const fallbackPct = defaultPpt / 10;
  return {
    purityPct: fallbackPct,
    minusPct: Math.round((100 - fallbackPct) * 100) / 100,
    purityPpt: defaultPpt,
    label: raw,
  };
}

export interface GirviItemValuationInput {
  metal: GirviMetal;
  grossWeightGrams: number;
  stoneDeductionGrams?: number;
  purityPct: number; // e.g., 75 for 75% pure metal (-25% impurity)
  fineRateRupeesPerGram: number; // Dashboard 24K Gold or 999 Silver rate per gram
  securityDeductionPct?: number; // Default 35 (65% LTV), or 50 (50% LTV), or custom
}

export interface GirviItemValuationResult {
  metal: GirviMetal;
  grossWeightGrams: number;
  stoneDeductionGrams: number;
  netWeightGrams: number;
  purityPct: number;
  impurityDeductionPct: number;
  impurityWeightGrams: number;
  actualPureMetalGrams: number;
  fineRateRupeesPerGram: number;
  fullMetalValueRupees: number;
  securityDeductionPct: number;
  securityMarginRupees: number;
  safeLoanValueRupees: number;
  loanAt35SecurityRupees: number;
  securityMargin35Rupees: number;
  loanAt25SecurityRupees: number;
  securityMargin25Rupees: number;
  loanAt50SecurityRupees: number;
  securityMargin50Rupees: number;
}

export interface GirviDualLtvMeters {
  principalRupees: number;
  actualMetalValueRupees: number;
  benchmarkMetalValueRupees: number;
  actualLtvPct: number;
  actualSecurityMarginPct: number;
  benchmarkLtvPct: number;
  benchmarkSecurityMarginPct: number;
  maxLendableAtDefaultRupees: number;
  lendableUsedPct: number;
  isDangerActual: boolean;
}

/**
 * Core Girvi Valuation & Security Formula:
 * 1. Net Weight = max(0, Gross Weight - Stone Deduction)
 * 2. Actual Pure Metal = Net Weight × (Purity % / 100)   [equivalently Net Weight - Impurity %]
 * 3. Full Metal Value = Actual Pure Metal × Actual Rate (₹/g)
 * 4. Security Value = Full Metal Value × (1 - Security Deduction % / 100)
 *    - 35% Security Value (-35%, Default) => 65% of Full Metal Value
 *    - 50% Security Value (-50%)          => 50% of Full Metal Value
 */
export function calculateGirviItemValuation(
  input: GirviItemValuationInput
): GirviItemValuationResult {
  const gross = Math.max(0, Number(input.grossWeightGrams) || 0);
  const stone = Math.max(0, Number(input.stoneDeductionGrams) || 0);
  const netWeightGrams = Math.max(0, Math.round((gross - stone) * 1000) / 1000);

  const purityPct = Math.max(0, Math.min(100, Number(input.purityPct) || 0));
  const impurityDeductionPct = Math.round((100 - purityPct) * 100) / 100;

  const actualPureMetalGrams = Math.round(netWeightGrams * (purityPct / 100) * 10000) / 10000;
  const impurityWeightGrams = Math.round((netWeightGrams - actualPureMetalGrams) * 10000) / 10000;

  const rate = Math.max(0, Number(input.fineRateRupeesPerGram) || 0);
  const fullMetalValueRupees = roundHalfUp(actualPureMetalGrams * rate);

  const loanAt35SecurityRupees = roundHalfUp(fullMetalValueRupees * 0.65);
  const securityMargin35Rupees = fullMetalValueRupees - loanAt35SecurityRupees;

  const loanAt25SecurityRupees = roundHalfUp(fullMetalValueRupees * 0.75);
  const securityMargin25Rupees = fullMetalValueRupees - loanAt25SecurityRupees;

  const loanAt50SecurityRupees = roundHalfUp(fullMetalValueRupees * 0.5);
  const securityMargin50Rupees = fullMetalValueRupees - loanAt50SecurityRupees;

  const secPct = Math.max(0, Math.min(95, input.securityDeductionPct ?? 35));
  const safeLoanValueRupees = roundHalfUp(fullMetalValueRupees * (1 - secPct / 100));
  const securityMarginRupees = fullMetalValueRupees - safeLoanValueRupees;

  return {
    metal: input.metal,
    grossWeightGrams: gross,
    stoneDeductionGrams: stone,
    netWeightGrams,
    purityPct,
    impurityDeductionPct,
    impurityWeightGrams,
    actualPureMetalGrams,
    fineRateRupeesPerGram: rate,
    fullMetalValueRupees,
    securityDeductionPct: secPct,
    securityMarginRupees,
    safeLoanValueRupees,
    loanAt35SecurityRupees,
    securityMargin35Rupees,
    loanAt25SecurityRupees,
    securityMargin25Rupees,
    loanAt50SecurityRupees,
    securityMargin50Rupees,
  };
}

export interface GirviLoanValuationSummary {
  items: GirviItemValuationResult[];
  totalGrossGrams: number;
  totalStoneGrams: number;
  totalNetGrams: number;
  totalPureGoldGrams: number;
  totalPureSilverGrams: number;
  goldMetalValueRupees: number;
  silverMetalValueRupees: number;
  totalMetalValueRupees: number;
  securityDeductionPct: number;
  securityMarginRupees: number;
  safeLoanValueRupees: number;
  loanAt35SecurityRupees: number;
  securityMargin35Rupees: number;
  loanAt25SecurityRupees: number;
  securityMargin25Rupees: number;
  loanAt50SecurityRupees: number;
  securityMargin50Rupees: number;
}

export function calculateGirviLoanValuation(
  items: GirviItemValuationInput[],
  securityDeductionPct: number = 35
): GirviLoanValuationSummary {
  const results = items.map((item) =>
    calculateGirviItemValuation({
      ...item,
      securityDeductionPct,
    })
  );

  let totalGrossGrams = 0;
  let totalStoneGrams = 0;
  let totalNetGrams = 0;
  let totalPureGoldGrams = 0;
  let totalPureSilverGrams = 0;
  let goldMetalValueRupees = 0;
  let silverMetalValueRupees = 0;

  for (const r of results) {
    totalGrossGrams += r.grossWeightGrams;
    totalStoneGrams += r.stoneDeductionGrams;
    totalNetGrams += r.netWeightGrams;
    if (r.metal === 'SILVER') {
      totalPureSilverGrams += r.actualPureMetalGrams;
      silverMetalValueRupees += r.fullMetalValueRupees;
    } else {
      totalPureGoldGrams += r.actualPureMetalGrams;
      goldMetalValueRupees += r.fullMetalValueRupees;
    }
  }

  const totalMetalValueRupees = goldMetalValueRupees + silverMetalValueRupees;
  const loanAt35SecurityRupees = roundHalfUp(totalMetalValueRupees * 0.65);
  const securityMargin35Rupees = totalMetalValueRupees - loanAt35SecurityRupees;

  const loanAt25SecurityRupees = roundHalfUp(totalMetalValueRupees * 0.75);
  const securityMargin25Rupees = totalMetalValueRupees - loanAt25SecurityRupees;

  const loanAt50SecurityRupees = roundHalfUp(totalMetalValueRupees * 0.5);
  const securityMargin50Rupees = totalMetalValueRupees - loanAt50SecurityRupees;

  const secPct = Math.max(0, Math.min(95, securityDeductionPct));
  const safeLoanValueRupees = roundHalfUp(totalMetalValueRupees * (1 - secPct / 100));
  const securityMarginRupees = totalMetalValueRupees - safeLoanValueRupees;

  return {
    items: results,
    totalGrossGrams: Math.round(totalGrossGrams * 1000) / 1000,
    totalStoneGrams: Math.round(totalStoneGrams * 1000) / 1000,
    totalNetGrams: Math.round(totalNetGrams * 1000) / 1000,
    totalPureGoldGrams: Math.round(totalPureGoldGrams * 10000) / 10000,
    totalPureSilverGrams: Math.round(totalPureSilverGrams * 10000) / 10000,
    goldMetalValueRupees,
    silverMetalValueRupees,
    totalMetalValueRupees,
    securityDeductionPct: secPct,
    securityMarginRupees,
    safeLoanValueRupees,
    loanAt35SecurityRupees,
    securityMargin35Rupees,
    loanAt25SecurityRupees,
    securityMargin25Rupees,
    loanAt50SecurityRupees,
    securityMargin50Rupees,
  };
}

/**
 * Dual LTV Meters:
 * 1) Principal against Actual Market Metal Value
 * 2) Principal against Girvi Benchmark Value & 35%-safe Lendable Limit
 */
export function computeGirviDualLtvMeters(params: {
  principalRupees: number;
  actualMetalValueRupees: number;
  benchmarkMetalValueRupees?: number;
  securityDeductionPct?: number;
}): GirviDualLtvMeters {
  const principal = Math.max(0, Number(params.principalRupees) || 0);
  const actualVal = Math.max(0, Number(params.actualMetalValueRupees) || 0);
  const benchVal =
    params.benchmarkMetalValueRupees && params.benchmarkMetalValueRupees > 0
      ? params.benchmarkMetalValueRupees
      : actualVal;
  const secPct = Math.max(0, Math.min(95, params.securityDeductionPct ?? 35));

  const actualLtvPct = actualVal > 0 ? Math.round((principal / actualVal) * 1000) / 10 : 0;
  const actualSecurityMarginPct = actualVal > 0 ? Math.round((100 - actualLtvPct) * 10) / 10 : 0;
  const benchmarkLtvPct = benchVal > 0 ? Math.round((principal / benchVal) * 1000) / 10 : 0;
  const benchmarkSecurityMarginPct = benchVal > 0 ? Math.round((100 - benchmarkLtvPct) * 10) / 10 : 0;
  const maxLendableAtDefaultRupees = roundHalfUp(benchVal * (1 - secPct / 100));
  const lendableUsedPct =
    maxLendableAtDefaultRupees > 0
      ? Math.round((principal / maxLendableAtDefaultRupees) * 1000) / 10
      : 0;

  return {
    principalRupees: principal,
    actualMetalValueRupees: actualVal,
    benchmarkMetalValueRupees: benchVal,
    actualLtvPct,
    actualSecurityMarginPct,
    benchmarkLtvPct,
    benchmarkSecurityMarginPct,
    maxLendableAtDefaultRupees,
    lendableUsedPct,
    isDangerActual: actualVal > 0 && actualLtvPct >= 100,
  };
}
