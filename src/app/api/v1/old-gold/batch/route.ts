import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { writeAuditLog } from '@/server/audit';
import { db } from '@/server/db';
import { safeJsonResponse } from '@/lib/json';
import { Direction, PayRefType, FlowKind, PayMode, Metal } from '@prisma/client';

export const dynamic = 'force-dynamic';

export interface OldGoldItemPayload {
  metal: 'GOLD' | 'SILVER';
  category: string;
  description?: string;
  grossWeightMg: number;
  stoneWeightMg?: number;
  otherDeductionMg?: number;
  purityLabel: string;
  testedPurityPpt: number;
  meltLossBp?: number;
  benchmarkRatePaisePerGram: string | number | bigint;
  agreedPricePaise?: string | number | bigint;
}

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const {
      voucherDate,
      customerId,
      customerName,
      customerPhone,
      customerPanAadhaar,
      disposition = 'CASH_PAYOUT',
      linkedSaleId,
      paymentMode = 'CASH',
      fundAccountId,
      rateSnapshotId,
      notes,
      items = [],
    } = body;

    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { ok: false, error: 'At least one old gold item is required' },
        { status: 400 }
      );
    }

    // Resolve customer info
    let finalCustomerName = customerName?.trim() || 'Walk-in Customer';
    let finalCustomerPhone = customerPhone?.replace(/\D/g, '') || null;
    let finalPanAadhaar = customerPanAadhaar?.trim() || null;

    if (customerId) {
      const cust = await db.customer.findUnique({ where: { id: customerId } });
      if (cust) {
        finalCustomerName = cust.name;
        finalCustomerPhone = cust.phone || finalCustomerPhone;
        if (!finalPanAadhaar && (cust as any).panNo) {
          finalPanAadhaar = (cust as any).panNo;
        }
      }
    }

    // Calculate item numbers and totals
    let totalGoldGrossMg = 0;
    let totalSilverGrossMg = 0;
    let totalSuggestedPaise = 0n;
    let totalAgreedPaise = 0n;

    const processedItems = items.map((it: OldGoldItemPayload, idx: number) => {
      const grossMg = Math.round(Number(it.grossWeightMg) || 0);
      if (grossMg <= 0) {
        throw new Error(`Item ${idx + 1}: Gross weight must be greater than zero`);
      }
      const stoneMg = Math.round(Number(it.stoneWeightMg) || 0);
      const otherMg = Math.round(Number(it.otherDeductionMg) || 0);
      const netMg = Math.max(0, grossMg - stoneMg - otherMg);

      const metal = it.metal === 'SILVER' ? Metal.SILVER : Metal.GOLD;
      if (metal === Metal.GOLD) {
        totalGoldGrossMg += grossMg;
      } else {
        totalSilverGrossMg += grossMg;
      }

      const testedPurityPpt = Math.min(1000, Math.max(1, Number(it.testedPurityPpt) || 916));
      const meltLossBp = Math.min(10000, Math.max(0, Number(it.meltLossBp ?? 150)));

      // fine weight = netWeight * (testedPurity / 1000) * (1 - meltLoss / 10000)
      const fineWeightGrams = (netMg / 1000) * (testedPurityPpt / 1000) * (1 - meltLossBp / 10000);
      const fineWeightMg = Math.round(fineWeightGrams * 1000);

      const benchRatePaisePerGram = BigInt(it.benchmarkRatePaisePerGram || 0);
      const suggestedValuePaise = BigInt(Math.round(fineWeightGrams * Number(benchRatePaisePerGram)));
      
      const agreedPricePaise = it.agreedPricePaise !== undefined && it.agreedPricePaise !== null && it.agreedPricePaise !== ''
        ? BigInt(it.agreedPricePaise)
        : suggestedValuePaise;

      totalSuggestedPaise += suggestedValuePaise;
      totalAgreedPaise += agreedPricePaise;

      return {
        metal,
        category: it.category?.trim() || (metal === Metal.GOLD ? 'Gold Ornament' : 'Silver Ornament'),
        description: it.description?.trim() || null,
        grossWeightMg: grossMg,
        stoneWeightMg: stoneMg,
        otherDeductionMg: otherMg,
        netWeightMg: netMg,
        purityLabel: it.purityLabel?.trim() || `${testedPurityPpt} Touch`,
        testedPurityPpt,
        meltLossBp,
        fineWeightMg,
        benchmarkRatePaisePerGram: benchRatePaisePerGram,
        suggestedValuePaise,
        agreedPricePaise,
        status: 'IN_SCRAP_LOCKER',
      };
    });

    const variancePaise = totalAgreedPaise - totalSuggestedPaise;

    // Income tax rule 269ST check for cash >= ₹2,00,000 (20,000,000 paise)
    if (disposition === 'CASH_PAYOUT' && paymentMode === 'CASH' && totalAgreedPaise >= 20000000n) {
      if (!finalPanAadhaar) {
        return NextResponse.json(
          {
            ok: false,
            error:
              'Income Tax Rule 269ST: PAN or Aadhaar is strictly mandatory for cash payouts of ₹2,00,000 or more',
          },
          { status: 400 }
        );
      }
    }

    const vDate = voucherDate ? new Date(voucherDate) : new Date();
    const datePrefix = vDate.toISOString().slice(2, 10).replace(/-/g, '');
    const voucherNo = `OGV-${datePrefix}-${Math.floor(1000 + Math.random() * 9000)}`;

    const result = await db.$transaction(async (tx) => {
      // 1. Create OldGoldVoucher
      const voucher = await tx.oldGoldVoucher.create({
        data: {
          voucherNo,
          voucherDate: vDate,
          customerId: customerId || null,
          customerName: finalCustomerName,
          customerPhone: finalCustomerPhone,
          customerPanAadhaar: finalPanAadhaar,
          totalGoldGrossMg,
          totalSilverGrossMg,
          totalSuggestedPaise,
          totalAgreedPaise,
          variancePaise,
          disposition,
          linkedSaleId: linkedSaleId || null,
          paymentMode: (paymentMode as PayMode) || PayMode.CASH,
          fundAccountId: fundAccountId || null,
          rateSnapshotId: rateSnapshotId || null,
          notes: notes || null,
          createdById: user.id,
          items: {
            create: processedItems,
          },
        },
        include: {
          items: true,
          customer: true,
        },
      });

      // 2. Post Cash Payout Ledger Entry if CASH_PAYOUT
      let paymentRecord = null;
      if (disposition === 'CASH_PAYOUT' && totalAgreedPaise > 0n) {
        paymentRecord = await tx.payment.create({
          data: {
            businessDate: vDate,
            refType: PayRefType.OLD_GOLD,
            refId: voucher.id,
            direction: Direction.OUT,
            flowKind: FlowKind.OLD_GOLD_PAYOUT,
            mode: (paymentMode as PayMode) || PayMode.CASH,
            amountPaise: totalAgreedPaise,
            fundAccountId: fundAccountId || null,
            createdById: user.id,
          },
        });
      }

      return { voucher, payment: paymentRecord };
    });

    await writeAuditLog({
      userId: user.id,
      action: 'CREATE_OLD_GOLD_BATCH',
      entity: 'OldGoldVoucher',
      entityId: result.voucher.id,
      after: {
        voucherNo: result.voucher.voucherNo,
        voucherDate: result.voucher.voucherDate,
        customerName: result.voucher.customerName,
        itemCount: result.voucher.items.length,
        totalGoldGrossMg,
        totalSilverGrossMg,
        totalAgreedPaise: totalAgreedPaise.toString(),
        disposition,
      },
    });

    return safeJsonResponse({
      ok: true,
      data: result.voucher,
      paymentId: result.payment?.id || null,
    });
  } catch (error: any) {
    console.error('Old gold batch error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to process old gold batch voucher' },
      { status: 500 }
    );
  }
}
