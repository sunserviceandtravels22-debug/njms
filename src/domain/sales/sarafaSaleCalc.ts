/**
 * World-Class Sarafa Sales & POS Calculation Engine
 * Implements strict Indian Sarafa jewelry calculation conventions:
 * 1. Net Metal Weight = Gross - Tare - Stone
 * 2. Fine Metal Weight = Net * (Purity / 1000)
 * 3. Metal Value = Net (grams) * Rate (₹/g)
 * 4. Wastage / Khad Allowance = Metal Value * Wastage %
 * 5. Making Charges: PER_GRAM (₹/g), PERCENT (of metal+wastage), FLAT
 * 6. Stone/Diamond Valuation: (Carats * Rate/ct) + Certification Fee
 * 7. Hallmarking Fee (BIS mandatory fee)
 * 8. Dual GST Regimes: Standard 3% (1.5% CGST + 1.5% SGST) vs Margin Scheme Rule 32(5)
 * 9. Cash and Multi-Tender split settlement with Promissory Udhar calculation.
 */

export type MakingChargeType = 'PER_GRAM' | 'PERCENT' | 'FLAT';
export type GstRegimeMode = 'STANDARD_3PCT' | 'MARGIN_SCHEME_RULE_32_5' | 'EXEMPT';

export interface SarafaSaleItemInput {
  inventoryItemId?: string;
  tagNo?: string;
  name: string;
  metal: 'GOLD' | 'SILVER';
  purityPpt: number; // e.g. 916 for 22K, 750 for 18K, 925 for Silver
  grossWeightMg: number;
  tareWeightMg?: number; // Thread, dori, enamel, wax, lac
  stoneWeightMg?: number; // Gemstone / diamond weight
  stoneCarats?: number; // Carats (1 carat = 200 mg)
  stoneRatePerCaratPaise?: bigint;
  stoneCertificationPaise?: bigint; // IGI / GIA cert fee
  ratePaisePerGram: bigint; // Metal rate from snapshot
  wastagePercent?: number; // e.g. 5.0% to 12.0%
  makingType?: MakingChargeType;
  makingValuePaise?: bigint; // Rate in paise/g, or basis points (e.g. 1000 = 10%), or flat paise
  hallmarkingFeePaise?: bigint; // Default: ₹4500 (₹45)
  discountPaise?: bigint; // Discretionary line-item discount
  huid?: string; // 6-digit Hallmark Unique ID
  hsn?: string; // HSN 7113 (Gold), 7114 (Silver)
}

export interface SarafaSaleItemComputation {
  netWeightMg: number;
  fineWeightMg: number;
  metalValuePaise: bigint;
  wastageValuePaise: bigint;
  effectiveMetalValuePaise: bigint;
  makingChargePaise: bigint;
  stoneCaratsComputed: number;
  stoneValuePaise: bigint;
  hallmarkingFeePaise: bigint;
  itemSubtotalPaise: bigint;
  discountPaise: bigint;
  itemTaxablePaise: bigint;
}

export interface SaleTaxSummaryInput {
  items: SarafaSaleItemComputation[];
  invoiceDiscountPaise?: bigint;
  /** Repair or polish charge: money only, no metal */
  serviceChargePaise?: bigint;
  gstMode?: GstRegimeMode;
  isInterState?: boolean;
  gstRateBp?: number; // from settings; 300 = 3%
  oldGoldPurchaseCostPaise?: bigint; // Used when gstMode === 'MARGIN_SCHEME_RULE_32_5'
}

export interface SaleTaxSummary {
  grossItemsPaise: bigint;
  lineDiscountPaise: bigint;
  invoiceDiscountPaise: bigint;
  totalDiscountPaise: bigint;
  taxableValuePaise: bigint;
  gstMode: GstRegimeMode;
  isInterState: boolean;
  cgstPaise: bigint; // 1.5%
  sgstPaise: bigint; // 1.5%
  igstPaise: bigint; // 3.0%
  totalGstPaise: bigint;
  preRoundTotalPaise: bigint;
  roundOffPaise: bigint; // Round to nearest ₹1 (±50 paise)
  finalInvoiceTotalPaise: bigint;
}

export interface SaleTenderSplitInput {
  finalInvoiceTotalPaise: bigint;
  cashPaise?: bigint;
  upiPaise?: bigint;
  cardPaise?: bigint;
  bankPaise?: bigint;
  oldGoldVoucherTotalPaise?: bigint;
  advanceAdjustedPaise?: bigint;
}

export interface SaleTenderSplitResult {
  totalPaidUpfrontPaise: bigint;
  promissoryCreditPaise: bigint; // Remaining unpaid balance -> Udhar
  isFullyPaid: boolean;
  isOverpaid: boolean;
  excessPaymentPaise: bigint;
  cashLimitExceeded: boolean; // Cash >= ₹2,00,000 (Section 269ST)
}

/**
 * Computes financial breakdown for an individual jewelry item sold.
 */
export function computeSarafaSaleItem(input: SarafaSaleItemInput): SarafaSaleItemComputation {
  const tareMg = Math.max(0, input.tareWeightMg || 0);
  const stoneMg = Math.max(0, input.stoneWeightMg || 0);
  const netWeightMg = Math.max(0, input.grossWeightMg - tareMg - stoneMg);

  const purityPpt = Math.min(1000, Math.max(1, input.purityPpt || 916));
  const fineWeightMg = Math.round(netWeightMg * (purityPpt / 1000));

  // Pure metal value
  const metalValuePaise = BigInt(Math.round((netWeightMg / 1000) * Number(input.ratePaisePerGram)));

  // Wastage / Khad
  const wastagePct = Math.max(0, input.wastagePercent || 0);
  const wastageValuePaise = BigInt(Math.round(Number(metalValuePaise) * (wastagePct / 100)));
  const effectiveMetalValuePaise = metalValuePaise + wastageValuePaise;

  // Making Charge
  const makingType = input.makingType || 'PER_GRAM';
  const makingVal = input.makingValuePaise || 0n;
  let makingChargePaise = 0n;

  if (makingType === 'PER_GRAM') {
    makingChargePaise = BigInt(Math.round((netWeightMg / 1000) * Number(makingVal)));
  } else if (makingType === 'PERCENT') {
    // If entered in basis points (e.g. 1000 = 10%) or percentage
    // PERCENT is always stored in basis points: 1200 = 12%
    const pct = Number(makingVal) / 10000;
    makingChargePaise = BigInt(Math.round(Number(effectiveMetalValuePaise) * pct));
  } else {
    // FLAT
    makingChargePaise = makingVal;
  }

  // Stone / Diamond valuation
  let stoneCarats = input.stoneCarats || 0;
  if (!stoneCarats && stoneMg > 0) {
    stoneCarats = stoneMg / 200; // 1 carat = 200 mg
  }
  const stoneRate = input.stoneRatePerCaratPaise || 0n;
  const stoneCert = input.stoneCertificationPaise || 0n;
  const stoneValuePaise = BigInt(Math.round(stoneCarats * Number(stoneRate))) + stoneCert;

  // Hallmarking fee
  const hallmarkingFeePaise = input.hallmarkingFeePaise !== undefined ? input.hallmarkingFeePaise : 4500n; // ₹45 default

  // Pre-discount item subtotal
  const itemSubtotalPaise =
    metalValuePaise + wastageValuePaise + makingChargePaise + stoneValuePaise + hallmarkingFeePaise;

  // Line item discount
  const discountPaise = input.discountPaise || 0n;
  const itemTaxablePaise = itemSubtotalPaise > discountPaise ? itemSubtotalPaise - discountPaise : 0n;

  return {
    netWeightMg,
    fineWeightMg,
    metalValuePaise,
    wastageValuePaise,
    effectiveMetalValuePaise,
    makingChargePaise,
    stoneCaratsComputed: stoneCarats,
    stoneValuePaise,
    hallmarkingFeePaise,
    itemSubtotalPaise,
    discountPaise,
    itemTaxablePaise,
  };
}

/**
 * Computes invoice totals, dual GST regimes, round-off, and final payable.
 */
export function computeSaleTaxSummary(input: SaleTaxSummaryInput): SaleTaxSummary {
  const grossItemsPaise = input.items.reduce((sum, it) => sum + it.itemSubtotalPaise, 0n) + (input.serviceChargePaise ?? 0n);
  const lineDiscountPaise = input.items.reduce((sum, it) => sum + it.discountPaise, 0n);
  const invoiceDiscountPaise = input.invoiceDiscountPaise || 0n;
  const totalDiscountPaise = lineDiscountPaise + invoiceDiscountPaise;

  const preDiscountTaxable = grossItemsPaise - lineDiscountPaise;
  const taxableValuePaise =
    preDiscountTaxable > invoiceDiscountPaise ? preDiscountTaxable - invoiceDiscountPaise : 0n;

  const gstMode = input.gstMode || 'STANDARD_3PCT';
  const isInterState = Boolean(input.isInterState);
  const rate = (input.gstRateBp ?? 300) / 10000;

  let cgstPaise = 0n;
  let sgstPaise = 0n;
  let igstPaise = 0n;

  if (gstMode === 'STANDARD_3PCT') {
    if (isInterState) {
      igstPaise = BigInt(Math.round(Number(taxableValuePaise) * rate));
    } else {
      cgstPaise = BigInt(Math.round(Number(taxableValuePaise) * (rate / 2)));
      sgstPaise = BigInt(Math.round(Number(taxableValuePaise) * (rate / 2)));
    }
  } else if (gstMode === 'MARGIN_SCHEME_RULE_32_5') {
    // GST applied ONLY on margin between Selling Price and Old Gold Purchase Cost
    const purchaseCost = input.oldGoldPurchaseCostPaise || 0n;
    const marginPaise = taxableValuePaise > purchaseCost ? taxableValuePaise - purchaseCost : 0n;

    if (marginPaise > 0n) {
      if (isInterState) {
        igstPaise = BigInt(Math.round(Number(marginPaise) * rate));
      } else {
        cgstPaise = BigInt(Math.round(Number(marginPaise) * (rate / 2)));
        sgstPaise = BigInt(Math.round(Number(marginPaise) * (rate / 2)));
      }
    }
  }
  // EXEMPT -> 0 GST

  const totalGstPaise = cgstPaise + sgstPaise + igstPaise;
  const preRoundTotalPaise = taxableValuePaise + totalGstPaise;

  // Round off to nearest ₹1 (100 paise)
  const roundedRupees = Math.round(Number(preRoundTotalPaise) / 100);
  const finalInvoiceTotalPaise = BigInt(roundedRupees * 100);
  const roundOffPaise = finalInvoiceTotalPaise - preRoundTotalPaise;

  return {
    grossItemsPaise,
    lineDiscountPaise,
    invoiceDiscountPaise,
    totalDiscountPaise,
    taxableValuePaise,
    gstMode,
    isInterState,
    cgstPaise,
    sgstPaise,
    igstPaise,
    totalGstPaise,
    preRoundTotalPaise,
    roundOffPaise,
    finalInvoiceTotalPaise,
  };
}

/**
 * Validates split tenders against invoice total, calculating unpaid Promissory Udhar.
 */
export function computeSaleTenderSplit(input: SaleTenderSplitInput): SaleTenderSplitResult {
  const cash = input.cashPaise || 0n;
  const upi = input.upiPaise || 0n;
  const card = input.cardPaise || 0n;
  const bank = input.bankPaise || 0n;
  const oldGold = input.oldGoldVoucherTotalPaise || 0n;
  const advance = input.advanceAdjustedPaise || 0n;

  const totalPaidUpfrontPaise = cash + upi + card + bank + oldGold + advance;
  const diff = input.finalInvoiceTotalPaise - totalPaidUpfrontPaise;

  const promissoryCreditPaise = diff > 0n ? diff : 0n;
  const excessPaymentPaise = diff < 0n ? -diff : 0n;

  // No Cash / Bank / UPI cap enforcement
  const cashLimitExceeded = false;

  return {
    totalPaidUpfrontPaise,
    promissoryCreditPaise,
    isFullyPaid: diff <= 0n,
    isOverpaid: diff < 0n,
    excessPaymentPaise,
    cashLimitExceeded,
  };
}
