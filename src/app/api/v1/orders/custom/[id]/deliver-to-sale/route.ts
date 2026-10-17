import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { writeAuditLog } from '@/server/audit';
import { db } from '@/server/db';
import { SaleStatus, PayRefType, FlowKind, Direction, PayMode } from '@prisma/client';
import { rupeesToPaise, paiseToRupees } from '@/domain/money';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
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

    const body = await req.json().catch(() => ({}));
    const {
      finalPriceRupees,
      balancePaidRupees = 0,
      paymentMode = 'CASH',
      notes,
    } = body;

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

    const advancePaise = order.advanceDepositPaise;
    const balancePaidPaise = rupeesToPaise(parseFloat(balancePaidRupees || '0'));
    const totalPaidPaise = advancePaise + balancePaidPaise;
    const promissoryPaise = totalPaise > totalPaidPaise ? totalPaise - totalPaidPaise : 0n;

    // Generate unique invoice number
    const now = new Date();
    const currentYear = now.getFullYear();
    const countThisYear = await db.sale.count({
      where: {
        createdAt: {
          gte: new Date(currentYear, 0, 1),
          lt: new Date(currentYear + 1, 0, 1),
        },
      },
    });
    const invoiceNo = `INV-${currentYear}-${(countThisYear + 1).toString().padStart(4, '0')}`;
    const idempotencyKey = `CUSTOM_ORDER_DELIVER_${order.id}_${Date.now()}`;

    const sale = await db.$transaction(async (tx) => {
      // 1. Create Sale
      const createdSale = await tx.sale.create({
        data: {
          invoiceNo,
          customerId: order.customerId,
          date: now,
          gstEnabled: true,
          subtotalPaise: totalPaise,
          discountPaise: 0n,
          taxablePaise: totalPaise,
          gstPaise: 0n,
          roundOffPaise: 0n,
          oldGoldAdjPaise: 0n,
          totalPaise: totalPaise,
          paidPaise: totalPaidPaise,
          advanceAdjustedPaise: advancePaise,
          promissoryCreditPaise: promissoryPaise,
          status: SaleStatus.COMPLETED,
          idempotencyKey,
          createdById: user.id,
        },
      });

      // 2. Create Sale Item
      const itemRatePaise = order.lockedRatePaisePerGram ?? 687000n;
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
        },
      });

      // 3. If balance was paid right now at delivery, record in cashbook
      if (balancePaidPaise > 0n) {
        await tx.payment.create({
          data: {
            businessDate: now,
            refType: PayRefType.SALE,
            refId: createdSale.id,
            direction: Direction.IN,
            flowKind: FlowKind.SALE_RECEIPT,
            mode: paymentMode as PayMode,
            amountPaise: balancePaidPaise,
            createdById: user.id,
          },
        });
      }

      // 4. Update Custom Order status
      await tx.customOrder.update({
        where: { id: order.id },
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
