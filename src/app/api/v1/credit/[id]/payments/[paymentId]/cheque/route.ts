// Implements: FR-CRD-04 | Screen: S-40 | Doc: docs/plans/2026-12-29-part8-udhari-khata.md §4 B9
// A cheque taken against udhari either clears or bounces.
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { guard } from '@/server/guard';
import { runInTransaction } from '@/server/services/accounting';
import { settleCheque } from '@/server/services/udhariPayments';
import { udhariFailure } from '@/server/services/udhariRequest';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest, { params }: { params: { id: string; paymentId: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    const { status } = await req.json();
    await runInTransaction((tx) =>
      settleCheque(tx, { creditId: params.id, paymentId: params.paymentId, userId: user.id, status: String(status) }),
    );
    return NextResponse.json({ ok: true, message: status === 'BOUNCED' ? 'Cheque bounced: the amount is due again' : 'Cheque cleared' });
  } catch (error) {
    return udhariFailure(error, 'Could not update the cheque');
  }
}

export const POST = guard('CASH_CANCEL', handlePOST, { once: true });
