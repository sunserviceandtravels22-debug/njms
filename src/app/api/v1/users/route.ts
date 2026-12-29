// Implements: FR-PLT-03 | Screen: S-91 | Doc: 03_TECH §10
// Owner manages who can sign in.
import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { Role } from '@prisma/client';
import { getSessionUser } from '@/server/auth';
import { writeAuditLog } from '@/server/audit';
import { db } from '@/server/db';
import { guard } from '@/server/guard';
import { passwordProblem, pinProblem } from '@/domain/security/loginRules';

export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await getSessionUser();
  if (!user || user.role !== 'OWNER') {
    return NextResponse.json({ ok: false, error: 'Only the owner can see logins' }, { status: 403 });
  }
  const users = await db.user.findMany({
    orderBy: { createdAt: 'asc' },
    include: { sessions: { where: { expiresAt: { gt: new Date() } }, select: { device: true, ip: true, lastSeenAt: true } } },
  });
  return NextResponse.json({
    ok: true,
    data: users.map((u) => ({
      id: u.id,
      name: u.name,
      username: u.username,
      role: u.role,
      active: u.active,
      hasPin: Boolean(u.pinHash),
      locked: Boolean(u.lockedUntil && u.lockedUntil > new Date()),
      devices: u.sessions,
      me: u.id === user.id,
    })),
  });
}

async function handlePOST(req: NextRequest) {
  const me = await getSessionUser();
  if (!me) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  const { name, username, role, password, pin } = await req.json().catch(() => ({}));

  const problem =
    (!name?.trim() && 'Enter the name') ||
    (!/^[a-z0-9_.]{3,30}$/i.test(username ?? '') && 'Username: 3 to 30 letters, numbers, dot or underscore') ||
    (!Object.values(Role).includes(role) && 'Choose a role') ||
    passwordProblem(String(password ?? '')) ||
    (pin ? pinProblem(String(pin)) : null);
  if (problem) return NextResponse.json({ ok: false, error: problem }, { status: 400 });
  if (await db.user.findUnique({ where: { username } })) {
    return NextResponse.json({ ok: false, error: 'That username is taken' }, { status: 409 });
  }

  const created = await db.user.create({
    data: {
      name: name.trim(),
      username,
      role,
      passwordHash: await bcrypt.hash(password, 12),
      pinHash: pin ? await bcrypt.hash(String(pin) + (process.env.PIN_PEPPER || ''), 12) : null,
    },
  });
  await writeAuditLog({ userId: me.id, action: 'CREATE_LOGIN', entity: 'User', entityId: created.id, after: { username, role } });
  return NextResponse.json({ ok: true, message: `Login created for ${created.name}` });
}

export const POST = guard('EDIT_RATES_SETTINGS', handlePOST);
