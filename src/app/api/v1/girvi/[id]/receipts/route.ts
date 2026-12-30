// Implements: FR-GIR-11 | Screen: S-52 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §5
// The receipts on one girvi, and taking one back.
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { guard } from '@/server/guard';
import { PinGate } from '@/server/auth/pinGate';
import { GirviError, reverseGirviReceipt } from '@/server/services/girviReceipts';
import { girviReceipts } from '@/server/services/girviReceiptList';

export const dynamic = 'force-dynamic';

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  const loan = await db.girviLoan.findUnique({ where: { id: params.id }, select: { loanNo: true } });
  if (!loan) return NextResponse.json({ ok: false, error: 'Girvi loan not found' }, { status: 404 });
  return NextResponse.json({ ok: true, data: await girviReceipts(loan.loanNo) });
}

async function handlePOST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    const body = await req.json();
    if (user.role !== 'OWNER') {
      const pin = await PinGate.authorize({ currentUser: user as any, requiredTier: 'MANAGER', pin: body.pin });
      if (!pin.authorized) return NextResponse.json({ ok: false, error: pin.error || 'A manager PIN is needed to reverse' }, { status: 403 });
    }
    await db.$transaction((tx) =>
      reverseGirviReceipt(tx, { loanId: params.id, receiptNo: String(body.receiptNo || ''), reason: String(body.reason || ''), userId: user.id }),
    );
    return NextResponse.json({ ok: true, message: `Receipt ${body.receiptNo} reversed` });
  } catch (error: any) {
    if (error instanceof GirviError) return NextResponse.json({ ok: false, error: error.message }, { status: error.status });
    console.error('Reverse girvi receipt error:', error);
    return NextResponse.json({ ok: false, error: 'Could not reverse. Nothing was changed.' }, { status: 500 });
  }
}

export const POST = guard('PAYMENT_TAKE', handlePOST, { once: true });
