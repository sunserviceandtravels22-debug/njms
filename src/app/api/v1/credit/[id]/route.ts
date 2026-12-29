// Implements: FR-CRD-04 | Screen: S-40 | Doc: docs/plans/2026-12-29-part8-udhari-khata.md §4 C3, C4
/**
 * PATCH /api/v1/credit/[id] — change interest and due terms from today
 */
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { safeJsonResponse } from '@/lib/json';
import { guard } from '@/server/guard';
import { runInTransaction } from '@/server/services/accounting';
import { changeTerms } from '@/server/services/udhariPayments';
import { udhariFailure } from '@/server/services/udhariRequest';

export const dynamic = 'force-dynamic';

async function handlePATCH(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    const body = await req.json();
    const updated = await runInTransaction((tx) => changeTerms(tx, params.id, user.id, body));
    return safeJsonResponse({ ok: true, data: updated });
  } catch (error) {
    return udhariFailure(error, 'Could not change the terms');
  }
}

export const PATCH = guard('UDHARI_OWNER', handlePATCH);
