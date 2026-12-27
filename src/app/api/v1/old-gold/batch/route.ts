import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { writeAuditLog } from '@/server/audit';
import { db } from '@/server/db';
import { safeJsonResponse } from '@/lib/json';
import { Direction, PayRefType, FlowKind, PayMode, Metal } from '@prisma/client';
import { PostingRules } from '@/server/services/postingRules';
import { GlPostingService } from '@/server/services/glPosting';
import { glAccountForPayMode } from '@/server/services/girviCompliance';
import { writeLog } from '@/server/services/activityLog';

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
      sellerIdType = 'Aadhaar',
      sellerDob,
      isAdultConfirmed = true,
      ownershipDeclared = true,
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

    // M7 Compliance Gates: Under-18 block & Ownership Declaration
    if (!isAdultConfirmed) {
      return NextResponse.json(
        { ok: false, error: 'Legal Block: Cannot purchase old gold/silver from a minor (under 18 years).' },
        { status: 400 }
      );
    }
    if (sellerDob) {
      const dobDate = new Date(sellerDob);
      const ageYears = (Date.now() - dobDate.getTime()) / (1000 * 60 * 60 * 24 * 365.25);
      if (ageYears < 18) {
        return NextResponse.json(
          { ok: false, error: `Legal Block: Seller age (${Math.floor(ageYears)} yrs) is under 18. Purchase prohibited.` },
          { status: 400 }
        );
      }
    }
    if (!ownershipDeclared) {
      return NextResponse.json(
        { ok: false, error: 'Signed seller ownership declaration is required before buying old ornaments.' },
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

    // M7 Statutory Rules:
    // 1. Income-tax s.36(4) / oldGold.cashLimitPaise (default ₹10,000/day cash payout cap; configurable)
    // 2. Rule 114B / 269ST PAN/Aadhaar check above ₹2,00,000
    const ogPolicyRows = await db.setting.findMany({
      where: { key: { in: ['oldGold.cashLimitPaise', 'oldGold.requireIdOnCash'] } },
    });
    const ogMap = new Map(ogPolicyRows.map((r) => [r.key, r.value]));
    const ogCashLimitRaw = ogMap.get('oldGold.cashLimitPaise');
    const ogCashLimitPaise =
      typeof ogCashLimitRaw === 'number' || typeof ogCashLimitRaw === 'string'
        ? BigInt(ogCashLimitRaw)
        : 1000000n; // ₹10,000 default s.36(4) limit

    if (disposition === 'CASH_PAYOUT' && paymentMode === 'CASH' && totalAgreedPaise > ogCashLimitPaise) {
      return NextResponse.json(
        {
          ok: false,
          code: 'OLD_GOLD_CASH_LIMIT',
          error: `Income-tax s.36(4) Cash Block: Old-metal cash payout ₹${Number(totalAgreedPaise) / 100} exceeds ₹${Number(ogCashLimitPaise) / 100}/day cap. Use Bank Transfer / UPI or Sale Exchange.`,
        },
        { status: 400 }
      );
    }

    if (totalAgreedPaise >= 20000000n && !finalPanAadhaar) {
      return NextResponse.json(
        {
          ok: false,
          error:
            'Income Tax Rule 269ST: PAN or Aadhaar is strictly mandatory for transactions of ₹2,00,000 or more',
        },
        { status: 400 }
      );
    }

    if (!finalPanAadhaar && Boolean(ogMap.get('oldGold.requireIdOnCash') ?? true) && disposition === 'CASH_PAYOUT') {
      // Allow if customer is linked with existing ID doc, otherwise require ID string
      if (!customerId) {
        return NextResponse.json(
          {
            ok: false,
            error: `Seller ID (${sellerIdType} / PAN) is mandatory for old-gold cash purchases.`,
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

      // 3. Post to Central 5-Ledger Protocol (OWNED Scrap Intake)
      for (const item of voucher.items) {
        await PostingRules.postOldGoldPurchase(tx, {
          voucherId: voucher.id,
          businessDate: vDate,
          metal: item.metal === Metal.SILVER ? 'SILVER' : 'GOLD',
          purityPpt: item.testedPurityPpt,
          grossWeightMg: item.grossWeightMg,
          fineWeightMg: item.fineWeightMg,
          paidPaise: item.agreedPricePaise,
          byUserId: user.id,
          rateSnapshotId: rateSnapshotId || undefined,
        });
      }

      // 4. Balanced GL entry (Dr 1008 Old Metal Stock / Cr Cash/Bank or Customer Credit)
      if (totalAgreedPaise > 0n) {
        const creditCode =
          disposition === 'CASH_PAYOUT'
            ? glAccountForPayMode(paymentMode)
            : disposition === 'KHATA_CREDIT'
            ? '2007'
            : '1005';
        await GlPostingService.postJournalEntry(tx, {
          journalDate: vDate,
          refType: 'OLD_GOLD',
          refId: voucher.voucherNo,
          narration: `Old gold purchase #${voucher.voucherNo} from ${finalCustomerName}`,
          createdById: user.id,
          lines: [
            { accountCode: '1008', debitPaise: totalAgreedPaise, creditPaise: 0n },
            { accountCode: creditCode, debitPaise: 0n, creditPaise: totalAgreedPaise },
          ],
        });
      }

      await writeLog({
        module: 'OLD_GOLD',
        entityType: 'OLD_GOLD_VOUCHER',
        entityId: voucher.id,
        action: 'OLD_GOLD_PURCHASED',
        after: {
          voucherNo: voucher.voucherNo,
          disposition,
          totalAgreedRupees: Number(totalAgreedPaise) / 100,
          sellerIdType,
          ownershipDeclared,
        },
        userId: user.id,
        tx,
      });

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
