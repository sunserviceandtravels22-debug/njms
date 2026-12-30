import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { writeAuditLog } from '@/server/audit';
import { db } from '@/server/db';
import { SaleStatus, PayRefType, FlowKind, Direction } from '@prisma/client';
import { rupeesToPaise, paiseToRupees } from '@/domain/money';
import { glAccountForPayMode } from '@/server/services/girviCompliance';
import { GlPostingService } from '@/server/services/glPosting';
import { splitInclusiveGst } from '@/domain/sales/inclusiveGst';
import { ensureAdvancePosted } from '@/server/services/orderAccounting';
import { businessToday } from '@/server/services/saleReversal';
import { guard } from '@/server/guard';
import { getLiveDashboardRates } from '@/server/services/dailyRates';
import { payModeOf } from '@/server/services/girviReceipts';
import { nextInvoiceNo } from '@/server/services/numbers';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const order = await db.customOrder.findUnique({
      where: { id: params.id },
      include: {
        customer: true,
        jobCards: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });

    if (!order) {
      return NextResponse.json({ ok: false, error: 'Custom order not found' }, { status: 404 });
    }

    if (order.status === 'DELIVERED') {
      return NextResponse.json(
        { ok: false, error: 'Custom order is already delivered' },
        { status: 400 }
      );
    }

    if (order.status === 'CANCELLED') {
      return NextResponse.json({ ok: false, error: 'This order is cancelled' }, { status: 400 });
    }

    const body = await req.json().catch(() => ({}));
    const {
      finalPriceRupees,
      balancePaidRupees = 0,
      paymentMode: rawMode = 'CASH',
      onCredit = false,
    } = body;
    const paymentMode = payModeOf(rawMode);

    const jobCard = order.jobCards[0];
    const grossMg = jobCard?.finishedGrossMg ?? order.targetGrossWeightMg;
    const netMg = jobCard?.finishedNetMg ?? order.targetGrossWeightMg;

    // Price determination
    let totalPaise = order.customAgreedQuotedPricePaise > 0n
      ? order.customAgreedQuotedPricePaise
      : order.systemCalculatedEstimatePaise;

    if (finalPriceRupees !== undefined && parseFloat(finalPriceRupees) > 0) {
      totalPaise = rupeesToPaise(parseFloat(finalPriceRupees));
    }

    if (totalPaise <= 0n) {
      return NextResponse.json({ ok: false, error: 'Set the price of this order before delivering it' }, { status: 400 });
    }

    // The rate fixed at booking, else today's: never a made-up figure
    let ratePaise = order.lockedRatePaisePerGram;
    if (!ratePaise) {
      const rates = await getLiveDashboardRates();
      const perGram = order.metal === 'SILVER' ? (rates.silver999PerGram * order.targetPurityPpt) / 999 : (rates.gold24PerGram * order.targetPurityPpt) / 999;
      if (!rates.hasDbRates || !(perGram > 0)) {
        return NextResponse.json({ ok: false, error: "Enter today's metal rate first" }, { status: 400 });
      }
      ratePaise = rupeesToPaise(Math.round(perGram * 100) / 100);
    }

    const advancePaise = order.advanceDepositPaise;
    const balancePaidPaise = rupeesToPaise(parseFloat(balancePaidRupees || '0'));
    const advanceUsedPaise = advancePaise < totalPaise ? advancePaise : totalPaise;
    if (balancePaidPaise > totalPaise - advanceUsedPaise) {
      return NextResponse.json({ ok: false, error: 'Amount received is more than the balance on this order' }, { status: 400 });
    }
    const totalPaidPaise = advanceUsedPaise + balancePaidPaise;
    const promissoryPaise = totalPaise - totalPaidPaise;
    // Nothing goes on udhari without someone choosing it
    if (promissoryPaise > 0n && onCredit !== true) {
      return NextResponse.json(
        {
          ok: false,
          code: 'BALANCE_UNPAID',
          error: `₹${paiseToRupees(promissoryPaise).toLocaleString('en-IN')} is still unpaid. Take it now, or choose to put it on udhari.`,
        },
        { status: 409 },
      );
    }

    const now = new Date();
    const idempotencyKey = `CUSTOM_ORDER_DELIVER_${order.id}_${Date.now()}`;

    // The quoted price already includes GST; when GST is on, the tax is taken out of it
    const gstRow = await db.setting.findUnique({ where: { key: 'gst.settings' } });
    const gst = (gstRow?.value ?? {}) as { enabled?: boolean; jewelleryBp?: number };
    const gstOn = gst.enabled !== false;
    const tax = splitInclusiveGst(totalPaise, gstOn ? gst.jewelleryBp ?? 300 : 0);

    const sale = await db.$transaction(async (tx) => {
      const invoiceNo = await nextInvoiceNo(tx, gstOn);

      // 1. Create Sale
      const createdSale = await tx.sale.create({
        data: {
          invoiceNo,
          customerId: order.customerId,
          date: now,
          gstEnabled: gstOn,
          gstMode: gstOn ? 'STANDARD_3PCT' : 'EXEMPT',
          cgstPaise: tax.cgstPaise,
          sgstPaise: tax.sgstPaise,
          subtotalPaise: tax.taxablePaise,
          discountPaise: 0n,
          taxablePaise: tax.taxablePaise,
          gstPaise: tax.gstPaise,
          roundOffPaise: 0n,
          oldGoldAdjPaise: 0n,
          totalPaise: totalPaise,
          paidPaise: totalPaidPaise,
          advanceAdjustedPaise: advanceUsedPaise,
          promissoryCreditPaise: promissoryPaise,
          status: SaleStatus.COMPLETED,
          idempotencyKey,
          createdById: user.id,
        },
      });

      // 2. Create Sale Item
      const itemRatePaise = ratePaise!;
      const metalValPaise = (BigInt(netMg) * itemRatePaise) / 1000n;
      await tx.saleItem.create({
        data: {
          saleId: createdSale.id,
          name: order.ornamentTitle,
          metal: order.metal,
          purityPpt: order.targetPurityPpt,
          grossWeightMg: grossMg,
          netWeightMg: netMg,
          tareWeightMg: 0,
          stoneWeightMg: Math.max(0, grossMg - netMg),
          ratePaisePerGram: itemRatePaise,
          metalValuePaise: metalValPaise,
          makingType: order.makingChargeType,
          makingValuePaise: order.customAgreedMakingRatePaise,
          wastagePercent: order.customAgreedWastagePercent,
          totalPaise: totalPaise,
          costPaise: metalValPaise,
          costIsEstimate: true,
        },
      });

      // 3. If balance was paid right now at delivery, record in cashbook
      if (balancePaidPaise > 0n) {
        await tx.payment.create({
          data: {
            businessDate: now,
            refType: PayRefType.SALE,
            refId: invoiceNo,
            direction: Direction.IN,
            flowKind: FlowKind.SALE_RECEIPT,
            mode: paymentMode,
            amountPaise: balancePaidPaise,
            createdById: user.id,
          },
        });
      }

      // Unpaid balance goes on udhari so it shows on the customer's account
      if (promissoryPaise > 0n) {
        const credit = await tx.customerCredit.create({
          data: {
            creditNo: `CR-${invoiceNo}`,
            saleId: createdSale.id,
            customerId: order.customerId,
            principalPaise: promissoryPaise,
            outstandingPrincipalPaise: promissoryPaise,
            agreementDate: now,
            promiseDate: new Date(now.getTime() + 30 * 86400000),
            notes: `Balance on order ${order.orderNo}`,
            createdById: user.id,
          },
        });
        await tx.sale.update({ where: { id: createdSale.id }, data: { creditId: credit.id } });
      }

      await ensureAdvancePosted(tx, order, user.id, businessToday());
      if (totalPaise > 0n) {
        await GlPostingService.postJournalEntry(tx, {
          journalDate: businessToday(),
          refType: 'POS_SALE',
          refId: invoiceNo,
          narration: `Order ${order.orderNo} delivered on ${invoiceNo}`,
          createdById: user.id,
          lines: [
            { accountCode: '2007', debitPaise: advanceUsedPaise, creditPaise: 0n },
            { accountCode: glAccountForPayMode(paymentMode), debitPaise: balancePaidPaise, creditPaise: 0n },
            { accountCode: '1005', debitPaise: promissoryPaise, creditPaise: 0n },
            { accountCode: '3001', debitPaise: 0n, creditPaise: tax.taxablePaise },
            { accountCode: '2002', debitPaise: 0n, creditPaise: tax.cgstPaise },
            { accountCode: '2003', debitPaise: 0n, creditPaise: tax.sgstPaise },
          ],
        });
      }

      // 4. Update Custom Order status
      await tx.customOrder.update({
        where: { id: order.id, status: order.status },
        data: {
          status: 'DELIVERED',
          convertedSaleId: createdSale.id,
        },
      });

      return createdSale;
    });

    // Write audit log
    await writeAuditLog({
      userId: user.id,
      action: 'DELIVER_CUSTOM_ORDER_TO_SALE',
      entityId: order.id,
      entity: 'CustomOrder',
      after: {
        orderNo: order.orderNo,
        invoiceNo: sale.invoiceNo,
        customerName: order.customer.name,
        totalRupees: paiseToRupees(totalPaise),
        advanceAdjustedRupees: paiseToRupees(advancePaise),
        balancePaidRupees: paiseToRupees(balancePaidPaise),
      },
    });

    return NextResponse.json({
      ok: true,
      saleId: sale.id,
      invoiceNo: sale.invoiceNo,
      message: `Custom order ${order.orderNo} delivered! Invoice #${sale.invoiceNo} generated successfully.`,
    });
  } catch (error: any) {
    console.error('Deliver to sale error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to deliver custom order to sale' },
      { status: 500 }
    );
  }
}

export const POST = guard('SALE_READ_WRITE', handlePOST, { once: true });
