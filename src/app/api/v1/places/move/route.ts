// Implements: FR-INV-08 | Screen: S-27 | Doc: docs/plans/2026-12-30-part10d-stock-places.md §6
// Putting pieces, packets or whole containers somewhere, by scanning or by selecting.
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { guard } from '@/server/guard';
import { movePlaceInto, PlaceError, putThings, resolveCode } from '@/server/services/places';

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
    const toId = String(body.toId || '');
    const itemIds: string[] = Array.isArray(body.itemIds) ? body.itemIds : [];
    const girviItemIds: string[] = Array.isArray(body.girviItemIds) ? body.girviItemIds : [];
    const containers: string[] = [];
    const labels: string[] = [];

    // A scanned code may be a piece, a packet or another box
    if (body.code) {
      const scanned = await resolveCode(db, String(body.code));
      if (!scanned) return NextResponse.json({ ok: false, error: `Nothing has the code ${body.code}` }, { status: 404 });
      labels.push(scanned.label);
      if (scanned.type === 'ITEM') itemIds.push(scanned.id);
      else if (scanned.type === 'GIRVI') girviItemIds.push(...scanned.itemIds);
      else containers.push(scanned.id);
    }

    const result = await db.$transaction(async (tx) => {
      for (const id of containers) await movePlaceInto(tx, { id, parentId: toId, userId: user.id });
      const base = { toId, userId: user.id, reason: body.reason, setHome: Boolean(body.setHome) };
      const stock = itemIds.length ? await putThings(tx, { ...base, itemIds }) : { moved: 0, warnings: [] as string[] };
      const girvi = girviItemIds.length ? await putThings(tx, { ...base, girviItemIds }) : { moved: 0, warnings: [] as string[] };
      return { moved: stock.moved + girvi.moved + containers.length, warnings: [...stock.warnings, ...girvi.warnings] };
    });
    return NextResponse.json({ ok: true, data: { ...result, label: labels[0] ?? null } });
  } catch (error) {
    return fail(error);
  }
}

export const POST = guard('STOCK_WRITE', handlePOST);
