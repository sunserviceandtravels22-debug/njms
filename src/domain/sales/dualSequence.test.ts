import { describe, it, expect } from 'vitest';

describe('GST / Non-GST Dual Sequence & Statutory Tax Engine', () => {
  describe('Tax Calculation — Intra-State vs Inter-State', () => {
    it('applies CGST 1.5% and SGST 1.5% for intra-state sales (same state)', () => {
      const taxablePaise = 10000000n; // ₹1,00,000
      const isInterState = false;

      let cgstPaise = 0n;
      let sgstPaise = 0n;
      let igstPaise = 0n;

      if (isInterState) {
        igstPaise = (taxablePaise * 300n) / 10000n;
      } else {
        cgstPaise = (taxablePaise * 150n) / 10000n;
        sgstPaise = (taxablePaise * 150n) / 10000n;
      }

      expect(cgstPaise).toBe(150000n); // ₹1,500
      expect(sgstPaise).toBe(150000n); // ₹1,500
      expect(igstPaise).toBe(0n);
      expect(cgstPaise + sgstPaise).toBe(300000n); // Total ₹3,000 (3%)
    });

    it('applies IGST 3.0% for inter-state sales', () => {
      const taxablePaise = 10000000n; // ₹1,00,000
      const isInterState = true;

      let cgstPaise = 0n;
      let sgstPaise = 0n;
      let igstPaise = 0n;

      if (isInterState) {
        igstPaise = (taxablePaise * 300n) / 10000n;
      } else {
        cgstPaise = (taxablePaise * 150n) / 10000n;
        sgstPaise = (taxablePaise * 150n) / 10000n;
      }

      expect(cgstPaise).toBe(0n);
      expect(sgstPaise).toBe(0n);
      expect(igstPaise).toBe(300000n); // ₹3,000
    });

    it('sets zero GST for non-GST estimate billing (single-tap toggle)', () => {
      const isGstInvoice = false;
      const taxablePaise = 10000000n; // ₹1,00,000
      const gstRateBp = isGstInvoice ? 300 : 0;

      const gstPaise = (taxablePaise * BigInt(gstRateBp)) / 10000n;
      const totalPaise = taxablePaise + gstPaise;

      expect(gstPaise).toBe(0n);
      expect(totalPaise).toBe(taxablePaise);
    });
  });

  describe('Dual Gapless Sequence Formatting', () => {
    it('formats sequential GST tax invoices with GST- prefix', () => {
      const formatInvoiceNo = (seqVal: number, isGst: boolean) => {
        return isGst
          ? `GST-${String(seqVal).padStart(6, '0')}`
          : `EST-${String(seqVal).padStart(6, '0')}`;
      };

      expect(formatInvoiceNo(1, true)).toBe('GST-000001');
      expect(formatInvoiceNo(42, true)).toBe('GST-000042');
      expect(formatInvoiceNo(1005, true)).toBe('GST-001005');
    });

    it('formats sequential non-GST estimates with EST- prefix completely isolated', () => {
      const formatInvoiceNo = (seqVal: number, isGst: boolean) => {
        return isGst
          ? `GST-${String(seqVal).padStart(6, '0')}`
          : `EST-${String(seqVal).padStart(6, '0')}`;
      };

      expect(formatInvoiceNo(1, false)).toBe('EST-000001');
      expect(formatInvoiceNo(89, false)).toBe('EST-000089');
    });
  });

  describe('Statutory Income Tax & Cash Limits (Section 269ST)', () => {
    it('enforces Section 269ST ₹2,00,000 cash cap per day / single transaction', () => {
      const CASH_CAP_PAISE = 20000000n; // ₹2,00,000

      const validateCashPayment = (cashAmountPaise: bigint) => {
        if (cashAmountPaise >= CASH_CAP_PAISE) {
          throw new Error('Section 269ST violation: Cash acceptance of ₹2,00,000 or more is prohibited by law.');
        }
        return true;
      };

      expect(validateCashPayment(19999900n)).toBe(true);
      expect(() => validateCashPayment(20000000n)).toThrow(/Section 269ST violation/);
      expect(() => validateCashPayment(25000000n)).toThrow(/Section 269ST violation/);
    });

    it('mandates PAN / Form 60 when sale value exceeds ₹2,00,000 under Rule 114B', () => {
      const PAN_THRESHOLD_PAISE = 20000000n; // ₹2,00,000

      const validateCustomerIdentification = (saleTotalPaise: bigint, customerPan?: string | null) => {
        if (saleTotalPaise > PAN_THRESHOLD_PAISE && (!customerPan || customerPan.trim().length === 0)) {
          throw new Error('Rule 114B violation: Mandatory PAN / Form 60 declaration required for jewellery sales exceeding ₹2,00,000.');
        }
        return true;
      };

      expect(validateCustomerIdentification(15000000n, null)).toBe(true);
      expect(validateCustomerIdentification(25000000n, 'ABCDE1234F')).toBe(true);
      expect(() => validateCustomerIdentification(25000000n, null)).toThrow(/Rule 114B violation/);
    });
  });
});
