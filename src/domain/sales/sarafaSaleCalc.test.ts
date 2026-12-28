import { describe, it, expect } from 'vitest';
import {
  computeSarafaSaleItem,
  computeSaleTaxSummary,
  computeSaleTenderSplit,
} from './sarafaSaleCalc';

describe('computeSarafaSaleItem', () => {
  it('correctly calculates net weight, metal value, wastage, making charges, and subtotal', () => {
    const item = computeSarafaSaleItem({
      name: '22K Gold Bangle',
      metal: 'GOLD',
      purityPpt: 916,
      grossWeightMg: 15500, // 15.5g
      tareWeightMg: 500, // 0.5g thread/enamel
      stoneWeightMg: 0,
      ratePaisePerGram: 700000n, // ₹7,000 / g
      wastagePercent: 6.0, // 6% wastage
      makingType: 'PER_GRAM',
      makingValuePaise: 45000n, // ₹450 / g
      hallmarkingFeePaise: 4500n, // ₹45
    });

    expect(item.netWeightMg).toBe(15000); // 15.0g
    expect(item.fineWeightMg).toBe(13740); // 15.0 * 0.916 = 13.74g
    expect(item.metalValuePaise).toBe(10500000n); // 15g * ₹7,000 = ₹1,05,000 (10500000 paise)
    expect(item.wastageValuePaise).toBe(630000n); // 6% of 10500000 = ₹6,300
    expect(item.makingChargePaise).toBe(675000n); // 15g * ₹450 = ₹6,750
    expect(item.hallmarkingFeePaise).toBe(4500n); // ₹45

    // Total = 10500000 + 630000 + 675000 + 4500 = 11809500 paise (₹1,18,095)
    expect(item.itemSubtotalPaise).toBe(11809500n);
  });

  it('calculates diamond studded jewelry with carats and certificate fees', () => {
    const item = computeSarafaSaleItem({
      name: '18K Diamond Solitaire Ring',
      metal: 'GOLD',
      purityPpt: 750,
      grossWeightMg: 4200, // 4.2g
      tareWeightMg: 0,
      stoneWeightMg: 400, // 400mg = 2.0 carats
      stoneCarats: 2.0,
      stoneRatePerCaratPaise: 6500000n, // ₹65,000 / ct
      stoneCertificationPaise: 250000n, // ₹2,500 IGI cert
      ratePaisePerGram: 560000n, // ₹5,600 / g (18K)
      wastagePercent: 0,
      makingType: 'FLAT',
      makingValuePaise: 500000n, // ₹5,000
    });

    expect(item.netWeightMg).toBe(3800); // 3.8g net gold
    expect(item.stoneValuePaise).toBe(13250000n); // (2 * 65000) + 2500 = ₹1,32,500
    expect(item.makingChargePaise).toBe(500000n);
  });
});

describe('computeSaleTaxSummary', () => {
  it('computes Standard 3% GST (1.5% CGST + 1.5% SGST) and rounds to nearest rupee', () => {
    const item = computeSarafaSaleItem({
      name: 'Gold Ring',
      metal: 'GOLD',
      purityPpt: 916,
      grossWeightMg: 10000,
      ratePaisePerGram: 700000n,
      wastagePercent: 0,
      makingType: 'FLAT',
      makingValuePaise: 0n,
      hallmarkingFeePaise: 0n,
    });

    const tax = computeSaleTaxSummary({
      items: [item],
      gstMode: 'STANDARD_3PCT',
      isInterState: false,
    });

    expect(tax.taxableValuePaise).toBe(7000000n); // ₹70,000
    expect(tax.cgstPaise).toBe(105000n); // 1.5% = ₹1,050
    expect(tax.sgstPaise).toBe(105000n); // 1.5% = ₹1,050
    expect(tax.totalGstPaise).toBe(210000n); // 3% = ₹2,100
    expect(tax.finalInvoiceTotalPaise).toBe(7210000n); // ₹72,100
  });

  it('computes GST Rule 32(5) Margin Scheme on refurbished old gold re-sale', () => {
    const item = computeSarafaSaleItem({
      name: 'Refurbished 22K Kada',
      metal: 'GOLD',
      purityPpt: 916,
      grossWeightMg: 20000,
      ratePaisePerGram: 700000n, // Sale value ₹1,40,000
      makingType: 'FLAT',
      makingValuePaise: 0n,
      hallmarkingFeePaise: 0n,
    });

    const tax = computeSaleTaxSummary({
      items: [item],
      gstMode: 'MARGIN_SCHEME_RULE_32_5',
      oldGoldPurchaseCostPaise: 13000000n, // Purchased at ₹1,30,000 -> Margin = ₹10,000
    });

    expect(tax.taxableValuePaise).toBe(14000000n);
    // Margin = ₹10,000 (1000000 paise). 3% on margin = ₹300 (30000 paise)
    expect(tax.totalGstPaise).toBe(30000n);
    expect(tax.cgstPaise).toBe(15000n);
    expect(tax.sgstPaise).toBe(15000n);
  });
});

describe('computeSaleTenderSplit', () => {
  it('allocates split tenders and computes promissory udhar balance', () => {
    const split = computeSaleTenderSplit({
      finalInvoiceTotalPaise: 35000000n, // ₹3,50,000
      cashPaise: 10000000n, // ₹1,00,000
      upiPaise: 5000000n, // ₹50,000
      oldGoldVoucherTotalPaise: 8000000n, // ₹80,000
      advanceAdjustedPaise: 2000000n, // ₹20,000
    });

    expect(split.totalPaidUpfrontPaise).toBe(25000000n); // ₹2,50,000
    expect(split.promissoryCreditPaise).toBe(10000000n); // ₹1,00,000 remaining Udhar
    expect(split.isFullyPaid).toBe(false);
    expect(split.cashLimitExceeded).toBe(false);
  });

  it('allows any cash amount without Section 269ST block (cashLimitExceeded stays false)', () => {
    const split = computeSaleTenderSplit({
      finalInvoiceTotalPaise: 25000000n,
      cashPaise: 25000000n, // ₹2,50,000
    });

    expect(split.cashLimitExceeded).toBe(false);
    expect(split.isFullyPaid).toBe(true);
  });
});
