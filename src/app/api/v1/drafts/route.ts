// Implements: FR-PLT-08 | Screen: S-04 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §11
// Each login's unfinished forms, so they can be continued on another device.
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { guard } from '@/server/guard';
import { DRAFT_DAYS } from '@/domain/drafts';

export const dynamic = 'force-dynamic';

const MAX = 200_000; // characters: far more than any form holds
const signedOut = () => NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return signedOut();
  await db.draft.deleteMany({ where: { userId: user.id, expiresAt: { lt: new Date() } } });
  const formType = req.nextUrl.searchParams.get('formType');
  const formKey = req.nextUrl.searchParams.get('formKey');
  const rows = await db.draft.findMany({ where: { userId: user.id, ...(formType ? { formType } : {}), ...(formKey ? { formKey } : {}) }, orderBy: { updatedAt: 'desc' }, take: 100 });
  return NextResponse.json({ ok: true, data: rows.map((r) => ({ formType: r.formType, formKey: r.formKey, payload: r.payload, updatedAt: r.updatedAt.getTime() })) });
}

// A draft is the person's own scratch paper
async function handlePUT(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return signedOut();
  const body = await req.json().catch(() => ({}));
  const formType = String(body.formType || '').slice(0, 40);
  const formKey = String(body.formKey || '').slice(0, 80);
  const payload = String(body.payload || '');
  if (!formType || !formKey || !payload || payload.length > MAX) return NextResponse.json({ ok: false, error: 'Nothing to keep' }, { status: 400 });
  const data = { payload, deviceId: String(body.deviceId || 'web').slice(0, 64), expiresAt: new Date(Date.now() + DRAFT_DAYS * 86_400_000) };
  await db.draft.upsert({ where: { userId_formType_formKey: { userId: user.id, formType, formKey } }, update: data, create: { userId: user.id, formType, formKey, ...data } });
  return NextResponse.json({ ok: true });
}

async function handleDELETE(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return signedOut();
  const formType = req.nextUrl.searchParams.get('formType') ?? '';
  const formKey = req.nextUrl.searchParams.get('formKey') ?? '';
  await db.draft.deleteMany({ where: { userId: user.id, formType, formKey } });
  return NextResponse.json({ ok: true });
}

export const PUT = guard('OWN_WORK', handlePUT);
export const DELETE = guard('OWN_WORK', handleDELETE);
