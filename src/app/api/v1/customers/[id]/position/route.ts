// Implements: FR-CUS-09 | Screen: S-21 | Doc: docs/plans/2026-12-30-part10c-customer-360-lending-room.md §3, §4.1
// The lending answer for one customer, their own limit, and their signed agreement.
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { guard } from '@/server/guard';
import { hasCapability } from '@/server/permissions';
import { writeLog } from '@/server/services/activityLog';
import { customerPosition, HOLD_ALL_PURPOSE } from '@/server/services/customerPosition';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  const q = req.nextUrl.searchParams;
  const extra = { newGoldValuePaise: Math.max(0, Number(q.get('newGold')) || 0), newSilverValuePaise: Math.max(0, Number(q.get('newSilver')) || 0) };
  const data = await customerPosition(params.id, extra);
  if (!data) return NextResponse.json({ ok: false, error: 'Customer not found' }, { status: 404 });

  // Staff see what is owed and the answer, not what the metal is worth
  if (!hasCapability(user.role, 'FINANCE_VIEW')) {
    return NextResponse.json({
      ok: true,
      data: { customer: data.customer, owedPaise: data.owedPaise, answer: data.answer, blockers: data.blockers, asOf: data.asOf, limited: true },
    });
  }
  return NextResponse.json({ ok: true, data });
}

async function handlePATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const customer = await db.customer.findUnique({ where: { id: params.id } });
  if (!customer) return NextResponse.json({ ok: false, error: 'Customer not found' }, { status: 404 });

  if (body.holdsAll !== undefined) {
    const granted = Boolean(body.holdsAll);
    await db.$transaction(async (tx) => {
      await tx.consentRecord.create({ data: { customerId: customer.id, purpose: HOLD_ALL_PURPOSE, granted } });
      await writeLog({ tx, userId: user.id, module: 'CUSTOMERS', entityType: 'CUSTOMER', entityId: customer.id, action: granted ? 'HOLD_ALL_DUES_AGREED' : 'HOLD_ALL_DUES_WITHDRAWN' });
    });
    return NextResponse.json({ ok: true });
  }

  if (body.ownLimitPct !== undefined) {
    if (user.role !== 'OWNER') return NextResponse.json({ ok: false, error: 'Only the owner can give a customer their own limit' }, { status: 403 });
    const pct = body.ownLimitPct === '' || body.ownLimitPct === null ? null : Number(body.ownLimitPct);
    const reason = String(body.reason || '').trim();
    if (pct !== null && !(pct > 0 && pct <= 100)) return NextResponse.json({ ok: false, error: 'Enter a limit between 1 and 100' }, { status: 400 });
    if (pct !== null && !reason) return NextResponse.json({ ok: false, error: 'Say why this customer gets their own limit' }, { status: 400 });
    await db.$transaction(async (tx) => {
      await tx.customer.update({ where: { id: customer.id }, data: { lendLimitBp: pct === null ? null : Math.round(pct * 100), lendLimitReason: pct === null ? null : reason.slice(0, 255) } });
      await writeLog({ tx, userId: user.id, module: 'CUSTOMERS', entityType: 'CUSTOMER', entityId: customer.id, action: 'LENDING_LIMIT_CHANGED', severity: 'WARN', reasonText: reason || undefined, after: { limitPct: pct ?? 'shop limit' } });
    });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ ok: false, error: 'Nothing to change' }, { status: 400 });
}

export const PATCH = guard('CUSTOMER_READ_WRITE', handlePATCH);
