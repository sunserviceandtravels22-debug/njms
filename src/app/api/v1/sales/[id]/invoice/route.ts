import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { paiseToRupees } from '@/domain/money';
import { mgToGrams } from '@/domain/weight';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const saleId = params.id;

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

    if (!sale) {
      return NextResponse.json({ ok: false, error: 'Sale invoice not found' }, { status: 404 });
    }

    // Fetch payments linked to this sale
    const payments = await db.payment.findMany({
      where: {
        refId: sale.invoiceNo,
      },
    });

    // Shop metadata (can be overridden via AppSettings in Sprint 2)
    const store = {
      name: 'NARAYAN JEWELLERS',
      legalName: 'Shri Narayan Jewellers Pvt. Ltd.',
      tagline: 'Hallmark Certified Gold & Silver Ornaments',
      address: 'Main Sarafa Bazar, Landmark Tower',
      cityStateZip: 'Varanasi, Uttar Pradesh - 221001',
      gstin: '09AAECN1234F1Z5',
      stateCode: '09',
      stateName: 'Uttar Pradesh',
      bisRegNo: 'HM/C-7590214829',
      phone: '+91 98765 43210',
      whatsapp: '+91 98765 43210',
      email: 'care@narayanjewellers.com',
      website: 'www.narayanjewellers.com',
    };

    // Customer
    const customer = {
      id: sale.customer?.id || null,
      name: sale.customer?.name || 'Walk-in Retail Client',
      phone: sale.customer?.phone || null,
      address: sale.customer?.address || 'Local Resident',
      city: sale.customer?.city || 'Varanasi',
      pan: sale.customer?.identityDocType === 'PAN' ? sale.customer.identityDocNumber : null,
      gstin: null as string | null,
      placeOfSupply: '09-Uttar Pradesh',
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
    const paymentBreakdown = payments.length > 0
      ? payments.map((p) => ({
          mode: p.mode,
          amount: paiseToRupees(p.amountPaise),
          ref: p.utr || null,
        }))
      : [
          {
            mode: 'CASH',
            amount: paiseToRupees(sale.paidPaise),
            ref: null,
          },
        ];

    const invoiceData = {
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
        bisHallmarking: 'The jewellery sold under this invoice is hallmarked under BIS norms.',
        purityGuarantee: 'Gold purity is 100% assayed and guaranteed by Narayan Jewellers.',
        terms: 'Exchange within 7 days against original invoice. Subject to Varanasi jurisdiction only.',
      },
    };

    return NextResponse.json({ ok: true, invoice: invoiceData });
  } catch (error: any) {
    console.error('Invoice generation error:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Failed to generate invoice' }, { status: 500 });
  }
}
