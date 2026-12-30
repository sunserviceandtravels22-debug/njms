// Implements: FR-CRD-09 | Screen: S-40 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §7.2
// Agreeing an instalment plan, holding a disputed entry, and the owner's standing for a customer.
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { guard } from '@/server/guard';
import { todayInIndia } from '@/domain/dates';
import { writeLog } from '@/server/services/activityLog';

export const dynamic = 'force-dynamic';

async function handlePATCH(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  const body = await req.json().catch(() => ({}));

  if (body.standing !== undefined) {
    if (user.role !== 'OWNER') return NextResponse.json({ ok: false, error: 'Only the owner can set the standing' }, { status: 403 });
    const standing = ['GOOD', 'WATCH', 'STOP'].includes(body.standing) ? body.standing : null;
    await db.$transaction(async (tx) => {
      await tx.customer.update({ where: { id: String(body.customerId) }, data: { standingOverride: standing } });
      await writeLog({ tx, userId: user.id, module: 'CUSTOMERS', entityType: 'CUSTOMER', entityId: String(body.customerId), action: 'STANDING_SET', after: { standing: standing ?? 'worked out' } });
    });
    return NextResponse.json({ ok: true });
  }

  const creditId = String(body.creditId || '');
  const credit = await db.customerCredit.findUnique({ where: { id: creditId } });
  if (!credit) return NextResponse.json({ ok: false, error: 'Udhari not found' }, { status: 404 });
  const data: Record<string, unknown> = {};
  if (body.disputedNote !== undefined) data.disputedNote = String(body.disputedNote || '').trim().slice(0, 255) || null;
  if (body.instalmentRupees !== undefined) {
    const each = Number(body.instalmentRupees) || 0;
    Object.assign(data, {
      instalmentPaise: each > 0 ? BigInt(Math.round(each * 100)) : null,
      instalmentEveryDays: each > 0 ? Math.max(1, Math.trunc(Number(body.everyDays) || 30)) : null,
      instalmentStart: each > 0 ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(String(body.start)) ? String(body.start) : todayInIndia()) : null,
    });
  }
  await db.$transaction(async (tx) => {
    await tx.customerCredit.update({ where: { id: creditId }, data });
    await writeLog({ tx, userId: user.id, module: 'CREDIT', entityType: 'CUSTOMER_CREDIT', entityId: creditId, action: body.disputedNote !== undefined ? 'UDHARI_DISPUTE' : 'UDHARI_PLAN', after: { disputed: (data.disputedNote as string) ?? undefined, instalment: body.instalmentRupees ?? undefined } });
  });
  return NextResponse.json({ ok: true });
}

export const PATCH = guard('PAYMENT_TAKE', handlePATCH);
