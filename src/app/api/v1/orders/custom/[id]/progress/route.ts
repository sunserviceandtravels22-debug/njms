// Implements: FR-ORD-06 | Screen: S-60 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §9.1, §9.4 (O17, O18)
// Moving an order to its next stage, changing the delivery date, and taking a further advance.
import { NextRequest, NextResponse } from 'next/server';
import { Direction, FlowKind, PayRefType } from '@prisma/client';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { guard } from '@/server/guard';
import { todayInIndia } from '@/domain/dates';
import { ensureAdvancePosted } from '@/server/services/orderAccounting';
import { GlPostingService } from '@/server/services/glPosting';
import { glAccountForPayMode } from '@/server/services/girviCompliance';
import { payModeOf } from '@/server/services/girviReceipts';
import { writeLog } from '@/server/services/activityLog';

export const dynamic = 'force-dynamic';

const STAGES = ['BOOKED', 'METAL_ISSUED', 'IN_PRODUCTION', 'HALLMARKING', 'READY_IN_SHOP'];

async function handlePOST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    const body = await req.json().catch(() => ({}));
    const order = await db.customOrder.findUnique({ where: { id: params.id } });
    if (!order) return NextResponse.json({ ok: false, error: 'Order not found' }, { status: 404 });
    if (order.status === 'DELIVERED' || order.status === 'CANCELLED') return NextResponse.json({ ok: false, error: `This order is ${order.status.toLowerCase()}` }, { status: 409 });
    const today = new Date(todayInIndia());
    const log = (tx: any, action: string, after: Record<string, unknown>, reasonText?: string) =>
      writeLog({ tx, userId: user.id, module: 'ORDERS', entityType: 'CUSTOM_ORDER', entityId: order.id, action, after: { orderNo: order.orderNo, ...after }, reasonText });

    if (body.stage !== undefined) {
      if (!STAGES.includes(body.stage)) return NextResponse.json({ ok: false, error: 'Unknown stage' }, { status: 400 });
      await db.$transaction(async (tx) => {
        await tx.customOrder.update({ where: { id: order.id }, data: { status: body.stage } });
        await log(tx, 'ORDER_STAGE', { from: order.status, to: body.stage });
      });
      return NextResponse.json({ ok: true, message: 'Stage updated' });
    }

    if (body.promiseDate !== undefined) {
      const date = String(body.promiseDate);
      const reason = String(body.reason || '').trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < todayInIndia()) return NextResponse.json({ ok: false, error: 'Enter the new date' }, { status: 400 });
      if (!reason) return NextResponse.json({ ok: false, error: 'Say why the date is moving' }, { status: 400 });
      await db.$transaction(async (tx) => {
        await tx.customOrder.update({ where: { id: order.id }, data: { customerPromiseDate: new Date(date) } });
        await log(tx, 'ORDER_DATE_MOVED', { from: order.customerPromiseDate.toISOString().slice(0, 10), to: date }, reason);
      });
      return NextResponse.json({ ok: true, message: 'Date moved' });
    }

    const amount = BigInt(Math.round((Number(body.advanceRupees) || 0) * 100));
    if (amount <= 0n) return NextResponse.json({ ok: false, error: 'Enter the advance' }, { status: 400 });
    const mode = payModeOf(body.paymentMode);
    await db.$transaction(async (tx) => {
      // The first advance goes into the accounts before this one is added to it
      await ensureAdvancePosted(tx, order, user.id, today);
      await tx.customOrder.update({ where: { id: order.id }, data: { advanceDepositPaise: { increment: amount } } });
      await tx.payment.create({
        data: { businessDate: today, refType: PayRefType.SALE, refId: order.id, direction: Direction.IN, flowKind: FlowKind.ORDER_ADVANCE, mode, amountPaise: amount, createdById: user.id },
      });
      await GlPostingService.postJournalEntry(tx, {
        journalDate: today,
        refType: 'ORDER_ADVANCE',
        refId: order.orderNo,
        narration: `Further advance on order ${order.orderNo}`,
        createdById: user.id,
        lines: [
          { accountCode: glAccountForPayMode(mode), debitPaise: amount, creditPaise: 0n },
          { accountCode: '2007', debitPaise: 0n, creditPaise: amount },
        ],
      });
      await log(tx, 'ORDER_ADVANCE_TAKEN', { rupees: Number(amount) / 100 });
    });
    return NextResponse.json({ ok: true, message: 'Advance recorded' });
  } catch (error: any) {
    console.error('Order progress error:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Could not save' }, { status: 500 });
  }
}

export const POST = guard('SALE_READ_WRITE', handlePOST, { once: true });
