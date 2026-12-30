// Implements: FR-INV-08 | Screen: S-27 | Doc: docs/plans/2026-12-30-part10d-stock-places.md §8
// Scanning everything in one place and saying what did not add up.
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { guard } from '@/server/guard';
import { writeLog } from '@/server/services/activityLog';
import { countPlace, PlaceError } from '@/server/services/places';

export const dynamic = 'force-dynamic';

const fail = (error: any) => {
  if (error instanceof PlaceError) return NextResponse.json({ ok: false, error: error.message, code: error.code }, { status: error.status });
  console.error('Places error:', error);
  return NextResponse.json({ ok: false, error: 'Could not save. Nothing was changed.' }, { status: 500 });
};

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    const body = await req.json();
    const result = await db.$transaction(async (tx) => {
      const counted = await countPlace(tx, { placeId: String(body.placeId || ''), codes: Array.isArray(body.codes) ? body.codes : [], userId: user.id });
      await writeLog({
        tx,
        userId: user.id,
        module: 'INVENTORY',
        entityType: 'PLACE',
        entityId: String(body.placeId),
        action: 'PLACE_COUNTED',
        severity: counted.missing.length || counted.outside.length ? 'WARN' : undefined,
        after: { found: counted.found.length, missing: counted.missing.map((m) => m.tagNo).join(', '), elsewhere: counted.elsewhere.length },
      });
      return counted;
    });
    return NextResponse.json({ ok: true, data: result });
  } catch (error) {
    return fail(error);
  }
}

export const POST = guard('STOCK_WRITE', handlePOST);
