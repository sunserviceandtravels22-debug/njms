import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { writeAuditLog } from '@/server/audit';
import { rupeesToPaise, paiseToRupees } from '@/domain/money';
import { PayMode } from '@prisma/client';
import { returnSaleItems, SaleReversalError } from '@/server/services/saleReversal';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const saleId = params.id;
    const body = await req.json();
    const {
      saleItemIds = [], // Array of SaleItem IDs to return; if empty or all, returns all items
      refundRupees = 0,
      paymentMethod = 'CASH',
      reason = 'Customer Return',
    } = body;

    const refundPaise = rupeesToPaise(parseFloat(refundRupees) || 0);

    let mode: PayMode = PayMode.CASH;
    const pm = (paymentMethod || 'CASH').toUpperCase();
    if (pm === 'UPI') mode = PayMode.UPI;
    else if (pm === 'CARD') mode = PayMode.CARD;
    else if (pm === 'BANK') mode = PayMode.BANK;
    else if (pm === 'CREDIT') mode = PayMode.CREDIT;

    const result = await db.$transaction(
      (tx) => returnSaleItems(tx, saleId, { saleItemIds, refundPaise, mode, userId: user.id, reason }),
      { timeout: 20000 }
    );

    await writeAuditLog({
      userId: user.id,
      action: 'RETURN_SALE_ITEMS',
      entity: 'Sale',
      entityId: saleId,
      after: {
        invoiceNo: result.invoiceNo,
        returnedItemsCount: result.count,
        refundRupees: paiseToRupees(result.refund),
        udhariReducedRupees: paiseToRupees(result.offUdhari),
        refundMode: mode,
        reason,
        status: result.status,
      },
    });

    return NextResponse.json({
      ok: true,
      message:
        result.offUdhari > 0n
          ? `Returned ${result.count} item(s). Udhari reduced by ₹${paiseToRupees(result.offUdhari).toLocaleString('en-IN')}.`
          : `Successfully returned ${result.count} item(s)`,
      data: {
        saleId,
        invoiceNo: result.invoiceNo,
        status: result.status,
        refundRupees: paiseToRupees(result.refund),
        restockedCount: result.count,
      },
    });
  } catch (error: any) {
    console.error('Process return error:', error);
    const status = error instanceof SaleReversalError ? 400 : 500;
    return NextResponse.json({ ok: false, error: error.message || 'Failed to process return' }, { status });
  }
}

export const POST = guard('SALE_RETURN', handlePOST, { once: true });
