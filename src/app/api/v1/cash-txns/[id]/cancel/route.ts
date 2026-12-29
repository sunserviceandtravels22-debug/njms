// Implements: FR-CSH-01 | Screen: S-50
// Reverse a hand-entered line. The first entry stays, with an opposite one beside it.
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { guard } from '@/server/guard';
import { runInTransaction } from '@/server/services/accounting';
import { reverseEntry } from '@/server/services/cashEntries';
import { cashFailure } from '@/server/services/cashRequest';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    const { reason } = await req.json().catch(() => ({ reason: '' }));
    const row = await runInTransaction((tx) => reverseEntry(tx, params.id, user.id, String(reason ?? '')));
    return NextResponse.json({ ok: true, data: { id: row.id, amountPaise: row.amountPaise.toString() } });
  } catch (error) {
    return cashFailure(error, 'Could not reverse the entry');
  }
}

export const POST = guard('CASH_CANCEL', handlePOST, { once: true });
