// Implements: FR-CSH-03 | Screen: S-50 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §9
// UPI and card money on its way to the bank, and every cheque waiting to clear.
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { guard } from '@/server/guard';
import { hasCapability } from '@/server/permissions';
import { runInTransaction } from '@/server/services/accounting';
import { settleEntryCheque, settleReceipt } from '@/server/services/cashEntries';
import { cashFailure } from '@/server/services/cashRequest';
import { paiseFrom } from '@/server/services/udhariRequest';
import { settleCheque } from '@/server/services/udhariPayments';

export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  const [waiting, reversals, udhariCheques, entryCheques] = await Promise.all([
    db.payment.findMany({
      where: { mode: { in: ['UPI', 'CARD'] }, direction: 'IN', utrChecked: false, reversedOfId: null },
      orderBy: { businessDate: 'asc' },
    }),
    db.payment.findMany({ where: { reversedOfId: { not: null } }, select: { reversedOfId: true } }),
    db.creditPayment.findMany({
      where: { chequeStatus: 'PENDING', reversedAt: null },
      include: { credit: { include: { customer: { select: { name: true } } } } },
    }),
    db.payment.findMany({ where: { chequeStatus: 'PENDING' }, orderBy: { businessDate: 'asc' } }),
  ]);
  const gone = new Set(reversals.map((r) => r.reversedOfId));

  return NextResponse.json({
    ok: true,
    data: {
      waiting: waiting
        .filter((p) => !gone.has(p.id))
        .map((p) => ({ id: p.id, date: p.businessDate.toISOString().slice(0, 10), mode: p.mode, amountPaise: p.amountPaise.toString(), utr: p.utr, ref: p.refId })),
      cheques: [
        ...udhariCheques.map((c) => ({
          id: c.id,
          creditId: c.creditId,
          date: c.paymentDate.toISOString().slice(0, 10),
          chequeNo: c.chequeNo,
          party: `${c.credit.customer.name} (udhari ${c.credit.creditNo})`,
          direction: 'IN',
          amountPaise: c.amountPaise.toString(),
        })),
        ...entryCheques
          .filter((p) => !gone.has(p.id))
          .map((p) => ({
            id: p.id,
            creditId: null,
            date: p.businessDate.toISOString().slice(0, 10),
            chequeNo: p.chequeNo,
            party: p.party || 'No name',
            direction: p.direction,
            amountPaise: p.amountPaise.toString(),
          })),
      ],
    },
  });
}

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    const body = await req.json();

    if (body.action === 'SETTLE') {
      await runInTransaction((tx) =>
        settleReceipt(tx, { id: String(body.id), userId: user.id, chargePaise: paiseFrom(body.chargeRupees) ?? 0n, utr: body.utr }),
      );
      return NextResponse.json({ ok: true, message: 'Marked as received in the bank' });
    }

    if (body.action === 'CHEQUE') {
      // A bounce undoes a receipt, which needs the same right as reversing one
      if (body.status === 'BOUNCED' && !hasCapability(user.role, 'CASH_CANCEL')) {
        return NextResponse.json({ ok: false, error: 'Ask a manager to mark a bounced cheque' }, { status: 403 });
      }
      await runInTransaction((tx) =>
        body.creditId
          ? settleCheque(tx, { creditId: String(body.creditId), paymentId: String(body.id), userId: user.id, status: String(body.status) })
          : settleEntryCheque(tx, { id: String(body.id), userId: user.id, status: String(body.status) }),
      );
      return NextResponse.json({ ok: true, message: body.status === 'BOUNCED' ? 'Cheque bounced: taken back out of the bank' : 'Cheque cleared' });
    }

    return NextResponse.json({ ok: false, error: 'Unknown action' }, { status: 400 });
  } catch (error) {
    return cashFailure(error, 'Could not update');
  }
}

export const POST = guard('CASH_ENTRY', handlePOST, { once: true });
