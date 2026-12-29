import { todayInIndia } from '@/domain/dates';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { safeJsonResponse } from '@/lib/json';
import { Direction, PayRefType, FlowKind, PayMode } from '@prisma/client';
import { glAccountForPayMode } from '@/server/services/girviCompliance';
import { GlPostingService } from '@/server/services/glPosting';
import { ensureAdvancePosted } from '@/server/services/orderAccounting';
import { businessToday } from '@/server/services/saleReversal';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest, { params }: { params: { id: string } }) {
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

    if (order.status === 'DELIVERED') {
      return NextResponse.json({ ok: false, error: 'This order is already delivered. Cancel or return its bill instead.' }, { status: 400 });
    }

    const advancePaidPaise = BigInt(order.advanceDepositPaise || 0);
    const asked = BigInt(forfeitedPaise);
    const forfeitPaise = asked < 0n ? 0n : asked > advancePaidPaise ? advancePaidPaise : asked;
    const refundPaise = advancePaidPaise - forfeitPaise;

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

      const claimed = await tx.customOrder.updateMany({
        where: { id: order.id, status: order.status },
        data: { status: 'CANCELLED' },
      });
      if (claimed.count !== 1) throw new Error('This order was just changed on another screen');

      // The advance leaves "owed to customer": part is paid back, the kept part is income
      await ensureAdvancePosted(tx, order, user.id, businessToday());
      if (advancePaidPaise > 0n) {
        await GlPostingService.postJournalEntry(tx, {
          journalDate: businessToday(),
          refType: 'ORDER_CANCEL',
          refId: order.orderNo,
          narration: `Order ${order.orderNo} cancelled: ${reason}`,
          createdById: user.id,
          lines: [
            { accountCode: '2007', debitPaise: advancePaidPaise, creditPaise: 0n },
            { accountCode: glAccountForPayMode(refundPaymentMode), debitPaise: 0n, creditPaise: refundPaise },
            { accountCode: '3001', debitPaise: 0n, creditPaise: forfeitPaise },
          ],
        });
      }

      // Post refund to cashbook if refund > 0
      if (refundPaise > 0n) {
        await tx.payment.create({
          data: {
            businessDate: new Date(todayInIndia()),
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

export const POST = guard('SALE_REVERSE', handlePOST, { once: true });
