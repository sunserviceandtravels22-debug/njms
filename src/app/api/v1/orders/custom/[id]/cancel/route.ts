import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { safeJsonResponse } from '@/lib/json';
import { Direction, PayRefType, FlowKind, PayMode } from '@prisma/client';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { forfeitedPaise = 0, refundPaymentMode = 'CASH', metalReturnedMg = 0, reason = 'Customer request' } = body;

    const order = await db.customOrder.findUnique({
      where: { id: params.id },
      include: { customer: true },
    });

    if (!order) return NextResponse.json({ ok: false, error: 'Custom order not found' }, { status: 404 });
    if (order.status === 'CANCELLED') return NextResponse.json({ ok: false, error: 'Order is already cancelled' }, { status: 400 });

    const advancePaidPaise = BigInt(order.advanceDepositPaise || 0);
    const forfeitPaise = BigInt(forfeitedPaise);
    const refundPaise = advancePaidPaise > forfeitPaise ? advancePaidPaise - forfeitPaise : 0n;

    const year = new Date().getFullYear();
    const count = (await (db as any).orderCancellationVoucher?.count().catch(() => 0)) || 0;
    const voucherNo = `OCV-${year}-${String(count + 1).padStart(4, '0')}`;

    const result = await db.$transaction(async (tx) => {
      const txClient = tx as any;

      const voucher = await txClient.orderCancellationVoucher.create({
        data: {
          voucherNo,
          orderId: order.id,
          cancelledDate: new Date(),
          advancePaidPaise,
          forfeitedPaise: forfeitPaise,
          refundedPaise: refundPaise,
          refundPaymentMode,
          metalReturnedMg: Number(metalReturnedMg),
          reason,
          cancelledById: user.id,
        },
      });

      await tx.customOrder.update({
        where: { id: order.id },
        data: { status: 'CANCELLED' },
      });

      // Post refund to cashbook if refund > 0
      if (refundPaise > 0n) {
        await tx.payment.create({
          data: {
            businessDate: new Date(),
            refType: PayRefType.SALE,
            refId: order.orderNo,
            direction: Direction.OUT,
            flowKind: FlowKind.REFUND,
            mode: refundPaymentMode === 'UPI' ? PayMode.UPI : refundPaymentMode === 'BANK' ? PayMode.BANK : PayMode.CASH,
            amountPaise: refundPaise,
            createdById: user.id,
          },
        });
      }

      return voucher;
    });

    return safeJsonResponse({ ok: true, data: result });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
}
