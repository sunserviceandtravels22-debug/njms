// Implements: FR-PLT-03 | Screen: S-91 | Doc: 03_TECH §10
import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { Role } from '@prisma/client';
import { getSessionUser } from '@/server/auth';
import { writeAuditLog } from '@/server/audit';
import { db } from '@/server/db';
import { guard } from '@/server/guard';
import { passwordProblem, pinProblem } from '@/domain/security/loginRules';

export const dynamic = 'force-dynamic';

async function handlePATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const me = await getSessionUser();
  if (!me) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  const target = await db.user.findUnique({ where: { id: params.id } });
  if (!target) return NextResponse.json({ ok: false, error: 'Login not found' }, { status: 404 });

  const { active, role, password, pin, unlock, signOut } = await req.json().catch(() => ({}));
  const problem =
    (password && passwordProblem(String(password))) ||
    (pin && pinProblem(String(pin))) ||
    (role && !Object.values(Role).includes(role) && 'Choose a role');
  if (problem) return NextResponse.json({ ok: false, error: problem }, { status: 400 });

  // There must always be an owner who can sign in
  const losesOwner = target.role === 'OWNER' && (active === false || (role && role !== 'OWNER'));
  if (losesOwner && (target.id === me.id || (await db.user.count({ where: { role: 'OWNER', active: true } })) <= 1)) {
    return NextResponse.json({ ok: false, error: 'You cannot remove your own owner access or the last owner' }, { status: 400 });
  }

  await db.user.update({
    where: { id: target.id },
    data: {
      ...(typeof active === 'boolean' ? { active } : {}),
      ...(role ? { role } : {}),
      ...(password ? { passwordHash: await bcrypt.hash(password, 12), failedLogins: 0, lockedUntil: null } : {}),
      ...(pin ? { pinHash: await bcrypt.hash(String(pin) + (process.env.PIN_PEPPER || ''), 12) } : {}),
      ...(unlock ? { failedLogins: 0, lockedUntil: null } : {}),
    },
  });
  // A disabled login, a new password or role takes effect at once
  if (signOut || active === false || password || role) {
    await db.session.deleteMany({ where: { userId: target.id, user: { id: { not: me.id } } } });
  }
  await writeAuditLog({
    userId: me.id,
    action: 'CHANGE_LOGIN',
    entity: 'User',
    entityId: target.id,
    after: { active, role, passwordChanged: Boolean(password), pinChanged: Boolean(pin), unlock, signOut },
  });
  return NextResponse.json({ ok: true, message: `Saved changes for ${target.name}` });
}

export const PATCH = guard('EDIT_RATES_SETTINGS', handlePATCH);
