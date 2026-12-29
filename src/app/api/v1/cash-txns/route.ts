// Implements: FR-CSH-01 | Screen: S-50 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §9
// A hand-entered cash or bank line, or money moved between the drawer and a bank.
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { guard } from '@/server/guard';
import { runInTransaction } from '@/server/services/accounting';
import { moveMoney, recordEntry } from '@/server/services/cashEntries';
import { cashFailure } from '@/server/services/cashRequest';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    const body = await req.json();
    const amountPaise = BigInt(body.amountPaise || 0);
    const confirmed = Boolean(body.confirmed || body.forceDuplicate);

    const created = await runInTransaction((tx) =>
      body.move
        ? moveMoney(tx, { userId: user.id, amountPaise, from: body.move.from, to: body.move.to, date: body.businessDate, note: body.note, confirmed })
        : recordEntry(tx, {
            userId: user.id,
            role: user.role,
            direction: body.direction,
            mode: body.mode || 'CASH',
            amountPaise,
            purpose: body.purpose,
            flowKind: body.flowKind,
            date: body.businessDate,
            party: body.party,
            note: body.note ?? body.notes,
            categoryId: body.categoryId,
            fundAccountId: body.fundAccountId,
            utr: body.utr,
            chequeNo: body.chequeNo,
            confirmed,
          }),
    );

    return NextResponse.json({
      ok: true,
      data: {
        id: created.id,
        flowKind: created.flowKind,
        purpose: created.purpose,
        amountPaise: created.amountPaise.toString(),
        businessDate: created.businessDate.toISOString().slice(0, 10),
      },
    });
  } catch (error) {
    return cashFailure(error, 'Could not save the entry');
  }
}

export const POST = guard('CASH_ENTRY', handlePOST, { once: true });
