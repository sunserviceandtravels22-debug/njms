// Implements: FR-CUS-08 | Screen: S-21 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §29
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { partyLedger } from '@/server/services/partyLedger';

export const dynamic = 'force-dynamic';

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  const data = await partyLedger(params.id);
  if (!data) return NextResponse.json({ ok: false, error: 'Customer not found' }, { status: 404 });
  return NextResponse.json({ ok: true, data });
}
