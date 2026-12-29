import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { writeAuditLog } from '@/server/audit';
import { cancelSale, SaleReversalError } from '@/server/services/saleReversal';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const saleId = params.id;
    const body = await req.json().catch(() => ({}));
    const { reason = 'History Correction' } = body;

    await db.$transaction((tx) => cancelSale(tx, saleId, user.id, reason), { timeout: 20000 });

    await writeAuditLog({
      userId: user.id,
      action: 'VOID_SALE',
      entity: 'Sale',
      entityId: saleId,
      reason,
    });

    return NextResponse.json({ ok: true, message: 'Sale transaction voided successfully' });
  } catch (error: any) {
    const status = error instanceof SaleReversalError ? 400 : 500;
    return NextResponse.json({ ok: false, error: error.message || 'Failed to void sale' }, { status });
  }
}

export const POST = guard('SALE_REVERSE', handlePOST);
