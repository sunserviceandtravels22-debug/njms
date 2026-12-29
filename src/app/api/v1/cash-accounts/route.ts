// Implements: FR-CSH-01 | Screen: S-50
// The shop's bank accounts, so each has its own balance.
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { todayInIndia } from '@/domain/dates';
import { guard } from '@/server/guard';
import { writeAuditLog } from '@/server/audit';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  const body = await req.json();
  const name = String(body.name ?? '').trim();
  if (!name) return NextResponse.json({ ok: false, error: 'Name the account, for example "SBI current"' }, { status: 400 });
  if (await db.fundAccount.findFirst({ where: { name, active: true } })) {
    return NextResponse.json({ ok: false, error: 'An account with this name already exists' }, { status: 400 });
  }
  const account = await db.fundAccount.create({
    data: { name: name.slice(0, 80), type: 'BANK', acceptsModes: ['BANK', 'UPI', 'CARD'], openingDate: new Date(todayInIndia()) },
  });
  await writeAuditLog({ userId: user.id, action: 'CREATE_BANK_ACCOUNT', entity: 'FundAccount', entityId: account.id, after: { name } });
  return NextResponse.json({ ok: true, data: { id: account.id, name: account.name } });
}

export const POST = guard('ACCOUNTS_WRITE', handlePOST, { once: true });
