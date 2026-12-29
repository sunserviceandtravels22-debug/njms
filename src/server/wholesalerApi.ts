// Implements: FR-PUR-01..09 | Screen: S-24 | Doc: docs/plans/2026-12-29-part1b-wholesaler-scenarios-and-wiring.md §5.3
// What every wholesaler route shares: one transaction, a PIN where the owner has one set,
// an audit line, and errors the person can act on.
import { NextRequest, NextResponse } from 'next/server';
import type { Prisma, User } from '@prisma/client';
import { getSessionUser } from '@/server/auth';
import { PinGate } from '@/server/auth/pinGate';
import { db } from '@/server/db';
import { writeAuditLog } from '@/server/audit';
import { rupeesToPaise } from '@/domain/money';
import { WholesalerError } from '@/server/services/wholesaler';

export const gramsToMgStrict = (value: unknown) => Math.round((Number(value) || 0) * 1000);
export const rupees = (value: unknown) => rupeesToPaise(Number(value) || 0);

export async function wholesalerAction(
  req: NextRequest,
  action: string,
  vendorId: string,
  work: (tx: Prisma.TransactionClient, body: any, user: User) => Promise<unknown>,
  { pin = false } = {},
) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  const body = await req.json();

  if (pin && user.pinHash) {
    const check = await PinGate.authorize({ currentUser: user, requiredTier: 'OWNER', pin: body.pin });
    if (!check.authorized) return NextResponse.json({ ok: false, error: check.error, needsPin: true }, { status: 403 });
  }

  try {
    const data = await db.$transaction((tx) => work(tx, body, user), { timeout: 30000 });
    const { pin: _pin, ...sent } = body;
    await writeAuditLog({ userId: user.id, action, entity: 'Wholesaler', entityId: vendorId, after: sent });
    return NextResponse.json({ ok: true, data: JSON.parse(JSON.stringify(data ?? null, (_, v) => (typeof v === 'bigint' ? v.toString() : v))) });
  } catch (error) {
    if (error instanceof WholesalerError) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
    console.error(`${action} failed:`, error);
    return NextResponse.json({ ok: false, error: 'Nothing was saved. Please try again.' }, { status: 500 });
  }
}
