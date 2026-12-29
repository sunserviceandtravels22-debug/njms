// Implements: FR-CRD-04 | Screen: S-40 | Doc: docs/plans/2026-12-29-part8-udhari-khata.md §4 C1
// Undo a udhari receipt. The entry stays on record with the reason.
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { guard } from '@/server/guard';
import { runInTransaction } from '@/server/services/accounting';
import { reversePayment } from '@/server/services/udhariPayments';
import { udhariFailure } from '@/server/services/udhariRequest';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest, { params }: { params: { id: string; paymentId: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    const { reason } = await req.json();
    await runInTransaction((tx) =>
      reversePayment(tx, { creditId: params.id, paymentId: params.paymentId, userId: user.id, reason: String(reason ?? '') }),
    );
    return NextResponse.json({ ok: true, message: 'Receipt reversed' });
  } catch (error) {
    return udhariFailure(error, 'Could not reverse the receipt');
  }
}

export const POST = guard('CASH_CANCEL', handlePOST, { once: true });
