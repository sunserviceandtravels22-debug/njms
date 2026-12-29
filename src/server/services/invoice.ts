// Implements: FR-POS-07, FR-SAL-09 | Screen: S-33 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §11
// The bill as printed. The first copy is saved, so a reprint always matches what the customer got.
import { db } from '@/server/db';
import { paiseToRupees } from '@/domain/money';
import { mgToGrams } from '@/domain/weight';
import { shopInfoFrom, stateCodeOf } from '@/domain/settings/shopInfo';

const DOC = 'SALE_INVOICE';

export async function buildInvoice(saleId: string) {
    // Find sale by id or invoiceNo
  const sale = await db.sale.findFirst({
      where: {
        OR: [
          { id: saleId },
          { invoiceNo: saleId },
        ],
      },
      include: {
        customer: true,
        items: true,
      },
    });

    if (!sale) return null;

    // Fetch payments linked to this sale
  const payments = await db.payment.findMany({
      where: {
        refId: sale.invoiceNo,
      },
    });

    // Shop details come only from Settings
  const settingRows = await db.setting.findMany({ where: { key: { startsWith: 'shop.' } } });
  const shop = shopInfoFrom(Object.fromEntries(settingRows.map((r) => [r.key, r.value])));
  const store = {
      name: shop.name,
      legalName: '',
      tagline: '',
      address: shop.address,
      cityStateZip: '',
      gstin: shop.gstin,
      stateCode: stateCodeOf(shop.gstin),
      stateName: '',
      bisRegNo: shop.bisRegNo,
      phone: shop.phone,
      whatsapp: shop.phone,
      email: '',
      website: '',
    };

    // Customer
  const customer = {
      id: sale.customer?.id || null,
      name: sale.customer?.name || 'Walk-in Retail Client',
      phone: sale.customer?.phone || null,
      address: sale.customer?.address || '',
      city: sale.customer?.city || '',
      pan: sale.customer?.identityDocType === 'PAN' ? sale.customer.identityDocNumber : null,
      gstin: null as string | null,
      placeOfSupply: store.stateCode,
    };

    // Calculate line items
  const items = sale.items.map((it, idx) => {
      const grossG = mgToGrams(it.grossWeightMg);
      const netG = mgToGrams(it.netWeightMg);
      const stoneG = mgToGrams(it.stoneWeightMg);
      const ratePerG = paiseToRupees(it.ratePaisePerGram);
      const metalVal = paiseToRupees(it.metalValuePaise);
      const makingVal = paiseToRupees(it.makingChargePaise);
      const stoneVal = paiseToRupees(it.stoneValuePaise);
      const totalVal = paiseToRupees(it.totalPaise);

      return {
        srNo: idx + 1,
        id: it.id,
        tagNo: it.tagNo || `ITEM-${idx + 1}`,
        huid: it.huid || 'N/A',
        hsn: it.hsn || (it.metal === 'GOLD' ? '7113' : '7114'),
        description: it.name,
        metal: it.metal,
        purity: it.purityPpt >= 999 ? '24K (99.9%)' : it.purityPpt === 916 ? '22K (91.6%)' : it.purityPpt === 750 ? '18K (75.0%)' : `${(it.purityPpt / 10).toFixed(1)}% Touch`,
        purityPpt: it.purityPpt,
        grossWeightGrams: grossG,
        stoneWeightGrams: stoneG,
        netWeightGrams: netG,
        ratePerGram: ratePerG,
        metalValue: metalVal,
        makingCharge: makingVal,
        stoneValue: stoneVal,
        totalAmount: totalVal,
      };
    });

    // Payment breakup
  const paymentBreakdown = payments.map((p) => ({
      mode: p.mode,
      amount: paiseToRupees(p.direction === 'IN' ? p.amountPaise : -p.amountPaise),
      ref: p.utr || null,
    }));

  return {
      invoiceNo: sale.invoiceNo,
      date: sale.date.toISOString(),
      createdAt: sale.createdAt.toISOString(),
      isGstInvoice: sale.gstEnabled,
      gstMode: sale.gstMode,
      status: sale.status,
      store,
      customer,
      items,
      totals: {
        grossAmount: paiseToRupees(sale.subtotalPaise),
        serviceCharge: paiseToRupees(sale.serviceChargePaise),
        serviceNote: sale.serviceNote ?? '',
        discount: paiseToRupees(sale.discountPaise),
        taxableAmount: paiseToRupees(sale.taxablePaise),
        cgst: paiseToRupees(sale.cgstPaise),
        sgst: paiseToRupees(sale.sgstPaise),
        igst: paiseToRupees(sale.igstPaise),
        totalGst: paiseToRupees(sale.gstPaise),
        oldGoldAdjustment: paiseToRupees(sale.oldGoldAdjPaise),
        roundOff: paiseToRupees(sale.roundOffPaise),
        netPayable: paiseToRupees(sale.totalPaise),
        amountPaid: paiseToRupees(sale.paidPaise),
        creditUdhar: paiseToRupees(sale.promissoryCreditPaise),
      },
      payments: paymentBreakdown,
      declarations: {
        // Claimed only when every gold piece on the bill carries its HUID
        bisHallmarking: sale.items.every((it) => it.metal !== 'GOLD' || it.huid)
          ? 'Gold jewellery on this invoice carries BIS hallmark HUID numbers.'
          : '',
        purityGuarantee: '',
        terms: shop.terms,
        payTo: [shop.upiId && `UPI: ${shop.upiId}`, shop.bankDetails].filter(Boolean).join(' · '),
      },
    };

}

/** The saved copy of a bill, creating it the first time. Current status is always shown. */
export async function savedInvoice(saleId: string, userId: string) {
  const sale = await db.sale.findFirst({ where: { OR: [{ id: saleId }, { invoiceNo: saleId }] }, select: { id: true, invoiceNo: true, status: true } });
  if (!sale) return null;
  let snapshot = await db.documentSnapshot.findUnique({ where: { docType_refId: { docType: DOC, refId: sale.id } } });
  if (!snapshot) {
    const data = await buildInvoice(sale.id);
    if (!data) return null;
    snapshot = await db.documentSnapshot.upsert({
      where: { docType_refId: { docType: DOC, refId: sale.id } },
      update: {},
      create: { docType: DOC, refId: sale.id, docNo: sale.invoiceNo, data, createdById: userId },
    });
  }
  return { ...(snapshot.data as Record<string, unknown>), status: sale.status, printCount: snapshot.printCount };
}

export const markPrinted = (saleId: string) =>
  db.documentSnapshot.updateMany({ where: { docType: DOC, refId: saleId }, data: { printCount: { increment: 1 } } });
