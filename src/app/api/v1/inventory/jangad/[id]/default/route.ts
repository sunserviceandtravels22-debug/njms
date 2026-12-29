import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { safeJsonResponse } from '@/lib/json';
import { writeAuditLog } from '@/server/audit';
import { ItemStatus } from '@prisma/client';

export const dynamic = 'force-dynamic';

import { chargeLostPieces } from '@/server/services/jangadMoney';
import { syncStock } from '@/server/services/stockLedger';
import { guard } from '@/server/guard';

async function handlePOST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user || (user.role !== 'OWNER' && user.role !== 'MANAGER')) {
      return NextResponse.json({ ok: false, error: 'Forbidden: Requires OWNER or MANAGER privilege' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const { legalNoticeRef, policeComplaintRef, notes = 'Jangad overdue default declared' } = body;

    const voucher = await db.jangadVoucher.findUnique({
      where: { id: params.id },
      include: { items: { include: { inventoryItem: true } }, customer: true },
    });

    if (!voucher) return NextResponse.json({ ok: false, error: 'Jangad voucher not found' }, { status: 404 });
    if (['SETTLED', 'CANCELLED', 'CLOSED', 'DEFAULTED'].includes(voucher.status)) {
      return NextResponse.json({ ok: false, error: 'Cannot default a closed voucher' }, { status: 400 });
    }

    const result = await db.$transaction(async (tx) => {
      // 1. Update Voucher to DEFAULTED
      const updatedVoucher = await tx.jangadVoucher.update({
        where: { id: voucher.id },
        data: {
          status: 'DEFAULTED',
          notes: `${voucher.notes || ''} [DEFAULT DECLARED: ${legalNoticeRef ? 'Notice #' + legalNoticeRef : ''} ${policeComplaintRef ? 'FIR #' + policeComplaintRef : ''} - ${notes}]`.trim(),
        },
      });

      // 2. Mark remaining items WITH_CUSTOMER as LOSS / DEFAULTED
      for (const it of voucher.items) {
        if (it.status === 'WITH_CUSTOMER') {
          await tx.jangadItem.update({
            where: { id: it.id },
            data: { status: 'DEFAULTED' },
          });

          await tx.inventoryItem.update({
            where: { id: it.inventoryItemId },
            data: { status: ItemStatus.LOST },
          });
        }
      }

      const lostValue = voucher.items
        .filter((it) => it.status === 'WITH_CUSTOMER')
        .reduce((n, it) => n + it.provisionalValuePaise, 0n);
      await chargeLostPieces(tx, voucher.voucherNo, voucher.customerId, lostValue, user.id);

      await syncStock(tx, voucher.items.map((it) => it.inventoryItemId), { type: 'LOSS', userId: user.id, refType: 'JANGAD', refId: voucher.id });

      return updatedVoucher;
    });

    await writeAuditLog({
      userId: user.id,
      action: 'JANGAD_DEFAULT_DECLARED',
      entity: 'JangadVoucher',
      entityId: voucher.id,
      after: {
        voucherNo: voucher.voucherNo,
        customerName: voucher.customer?.name,
        legalNoticeRef,
        policeComplaintRef,
      },
    });

    return safeJsonResponse({ ok: true, data: result });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
}

export const POST = guard('STOCK_WRITE', handlePOST);
