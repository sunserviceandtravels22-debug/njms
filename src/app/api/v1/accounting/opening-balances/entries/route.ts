// Implements: FR-SET-03 | Screen: S-90 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §31
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { writeAuditLog } from '@/server/audit';
import { db } from '@/server/db';
import { assertCapability } from '@/server/permissions';
import { enterOldGirvi, enterOldUdhari, OpeningEntryError } from '@/server/services/openingEntries';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    assertCapability(user.role, 'EDIT_RATES_SETTINGS');

    const opening = await db.setting.findUnique({ where: { key: 'accounting.openingBalances' } });
    if ((opening?.value as { locked?: boolean } | null)?.locked) {
      return NextResponse.json(
        { ok: false, error: 'Opening balances are locked. Old entries can no longer be added here.' },
        { status: 400 },
      );
    }

    const body = await req.json();
    const girvi = body.type === 'GIRVI';
    const saved = girvi ? await enterOldGirvi(body, user.id) : await enterOldUdhari(body, user.id);
    const reference = 'loanNo' in saved ? saved.loanNo : saved.creditNo;

    await writeAuditLog({
      userId: user.id,
      action: girvi ? 'OPENING_GIRVI_ENTERED' : 'OPENING_UDHARI_ENTERED',
      entity: girvi ? 'GirviLoan' : 'CustomerCredit',
      entityId: saved.id,
      after: { reference },
    });
    return NextResponse.json({ ok: true, message: `Saved ${reference}` });
  } catch (error: any) {
    const status = error instanceof OpeningEntryError ? 400 : 500;
    return NextResponse.json({ ok: false, error: error.message || 'Failed to save' }, { status });
  }
}

export const POST = guard('EDIT_RATES_SETTINGS', handlePOST, { once: true });
