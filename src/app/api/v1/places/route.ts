// Implements: FR-INV-08 | Screen: S-27 | Doc: docs/plans/2026-12-30-part10d-stock-places.md §3, §4
// Every place with what it holds, and making new ones.
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { guard } from '@/server/guard';
import { writeLog } from '@/server/services/activityLog';
import { createPlaces, PlaceError, placesOverview } from '@/server/services/places';

export const dynamic = 'force-dynamic';

const fail = (error: any) => {
  if (error instanceof PlaceError) return NextResponse.json({ ok: false, error: error.message, code: error.code }, { status: error.status });
  console.error('Places error:', error);
  return NextResponse.json({ ok: false, error: 'Could not save. Nothing was changed.' }, { status: 500 });
};

export async function GET() {
  if (!(await getSessionUser())) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  return NextResponse.json({ ok: true, data: await placesOverview(db) });
}

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    const body = await req.json();
    const made = await db.$transaction(async (tx) => {
      const places = await createPlaces(tx, body);
      await writeLog({ tx, userId: user.id, module: 'INVENTORY', entityType: 'PLACE', entityId: places[0].id, action: 'PLACES_ADDED', after: { codes: places.map((p) => p.code).join(', ') } });
      return places;
    });
    return NextResponse.json({ ok: true, message: `Added ${made.map((p) => p.code).join(', ')}`, data: made.map((p) => ({ id: p.id, code: p.code, name: p.name })) });
  } catch (error) {
    return fail(error);
  }
}

export const POST = guard('STOCK_WRITE', handlePOST, { once: true });
