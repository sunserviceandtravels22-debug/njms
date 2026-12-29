// Implements: FR-PLT-04, FR-PLT-04a | Screen: S-80 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §3
// Read settings; save one section at a time, checked against the list of settings.
// Only listed settings can be written, so this route cannot touch the day lock or other records.
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/server/db';
import { getSessionUser } from '@/server/auth';
import { applySection, sectionById } from '@/domain/settings/registry';
import { writeLog } from '@/server/services/activityLog';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

async function allSettings() {
  const rows = await db.setting.findMany();
  return Object.fromEntries(rows.map((s) => [s.key, s.value as unknown]));
}

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ code: 'UNAUTHORIZED', message: 'Not authenticated' }, { status: 401 });
  }
  const settings = await allSettings();
  return NextResponse.json({ ok: true, data: settings, settings });
}

async function handlePUT(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false, error: 'Not authenticated' }, { status: 401 });

  try {
    const body = await request.json();
    const section = sectionById(String(body.section ?? ''));
    if (!section || !body.values || typeof body.values !== 'object') {
      return NextResponse.json({ ok: false, error: 'Unknown settings section' }, { status: 400 });
    }
    const current = await allSettings();
    const { updates, errors } = applySection(current, section, body.values);
    if (Object.keys(errors).length) {
      return NextResponse.json({ ok: false, error: 'Some values need correcting. Nothing was saved.', fields: errors }, { status: 400 });
    }

    const changed = Object.entries(updates).filter(([key, value]) => JSON.stringify(current[key]) !== JSON.stringify(value));
    await db.$transaction(async (tx) => {
      for (const [key, value] of changed) {
        await tx.setting.upsert({
          where: { key },
          update: { value: value as any, updatedById: user.id },
          create: { key, value: value as any, updatedById: user.id },
        });
        await writeLog({
          tx,
          userId: user.id,
          module: 'SETTINGS',
          entityType: 'Setting',
          entityId: key,
          action: 'UPDATE_SETTING',
          before: { value: current[key] ?? null },
          after: { value, section: section.title },
        });
      }
    });
    return NextResponse.json({ ok: true, message: changed.length ? 'Saved.' : 'Nothing had changed.' });
  } catch (error) {
    console.error('Save settings error:', error);
    return NextResponse.json({ ok: false, error: 'Could not save. Nothing was changed.' }, { status: 500 });
  }
}

export const PUT = guard('EDIT_RATES_SETTINGS', handlePUT);
