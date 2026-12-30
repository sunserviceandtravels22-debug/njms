// Implements: FR-DOC-01 | Screen: S-95 | Doc: docs/plans/2026-12-30-part10b-documents-and-counter-steps.md §2
// Counting a print, so the next one is marked as a duplicate.
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

async function handlePATCH(_req: NextRequest, { params }: { params: { id: string } }) {
  if (!(await getSessionUser())) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  const row = await db.paper.update({ where: { id: params.id }, data: { prints: { increment: 1 } } }).catch(() => null);
  if (!row) return NextResponse.json({ ok: false, error: 'Paper not found' }, { status: 404 });
  return NextResponse.json({ ok: true, data: { prints: row.prints } });
}

export const PATCH = guard('OWN_WORK', handlePATCH);
