// Implements: FR-PLT-04, FR-PLT-04a | Screen: S-80 | Doc: 03_TECH §9, §10

import { NextResponse } from 'next/server';
import { db } from '@/server/db';
import { getSessionUser } from '@/server/auth';
import { assertCapability } from '@/server/permissions';
import { writeAuditLog } from '@/server/audit';
import { guard } from '@/server/guard';

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ code: 'UNAUTHORIZED', message: 'Not authenticated' }, { status: 401 });
  }

  const settingsList = await db.setting.findMany();
  const settingsMap: Record<string, unknown> = {};
  for (const s of settingsList) {
    settingsMap[s.key] = s.value;
  }

  return NextResponse.json({ ok: true, data: settingsMap, settings: settingsMap });
}

async function handlePUT(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ ok: false, code: 'UNAUTHORIZED', error: 'Not authenticated', message: 'Not authenticated' }, { status: 401 });
  }

  try {
    assertCapability(user.role, 'EDIT_RATES_SETTINGS');
  } catch {
    return NextResponse.json({ ok: false, code: 'FORBIDDEN', error: 'Only Owner can edit settings', message: 'Only Owner can edit settings' }, { status: 403 });
  }

  try {
    const body = await request.json();

    // Support batch updates ({ updates: { key: value, ... } })
    if (body.updates && typeof body.updates === 'object' && !Array.isArray(body.updates)) {
      const results: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(body.updates)) {
        const before = await db.setting.findUnique({ where: { key: k } });
        const updated = await db.setting.upsert({
          where: { key: k },
          update: { value: v as any, updatedById: user.id },
          create: { key: k, value: v as any, updatedById: user.id },
        });
        await writeAuditLog({
          userId: user.id,
          action: 'UPDATE_SETTING',
          entity: 'Setting',
          entityId: k,
          before: before?.value,
          after: v,
        });
        results[k] = updated.value;
      }
      return NextResponse.json({ ok: true, data: results });
    }

    const { key, value } = body;
    if (!key || value === undefined) {
      return NextResponse.json({ ok: false, code: 'VALIDATION_ERROR', error: 'Key and value required', message: 'Key and value required' }, { status: 400 });
    }

    const before = await db.setting.findUnique({ where: { key } });

    const updated = await db.setting.upsert({
      where: { key },
      update: { value, updatedById: user.id },
      create: { key, value, updatedById: user.id },
    });

    await writeAuditLog({
      userId: user.id,
      action: 'UPDATE_SETTING',
      entity: 'Setting',
      entityId: key,
      before: before?.value,
      after: value,
    });

    return NextResponse.json({ ok: true, key: updated.key, value: updated.value });
  } catch (error: any) {
    return NextResponse.json({ ok: false, code: 'SERVER_ERROR', error: error.message || 'Failed to update setting', message: 'Failed to update setting' }, { status: 500 });
  }
}

export const PUT = guard('EDIT_RATES_SETTINGS', handlePUT);
