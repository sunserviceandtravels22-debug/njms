// Implements: FR-INV-08 | Screen: S-27 | Doc: docs/plans/2026-12-30-part10d-stock-places.md §4
// One place: what is in it, what it should weigh, and changing, moving or retiring it.
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { guard } from '@/server/guard';
import { hasCapability } from '@/server/permissions';
import { writeLog } from '@/server/services/activityLog';
import { address, shouldWeigh, within } from '@/domain/places/places';
import { weighPlace } from '@/server/services/placeWeighing';
import { IN_KEEPING, movePlaceInto, PlaceError, placeTree, retirePlace, updatePlace } from '@/server/services/places';

export const dynamic = 'force-dynamic';

const fail = (error: any) => {
  if (error instanceof PlaceError) return NextResponse.json({ ok: false, error: error.message, code: error.code }, { status: error.status });
  console.error('Places error:', error);
  return NextResponse.json({ ok: false, error: 'Could not save. Nothing was changed.' }, { status: 500 });
};

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  if (!(await getSessionUser())) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  const tree = await placeTree(db);
  const place = tree.get(params.id);
  if (!place) return NextResponse.json({ ok: false, error: 'Place not found' }, { status: 404 });
  const inside = within(tree, place.id);
  const [items, packets, moves, tray] = await Promise.all([
    db.inventoryItem.findMany({ where: { placeId: { in: inside }, status: { in: IN_KEEPING } }, orderBy: { tagNo: 'asc' } }),
    db.girviItem.findMany({ where: { locationId: { in: inside }, isReleased: false, girviLoan: { handoverState: { not: 'SETTLED' } } }, include: { girviLoan: { select: { loanNo: true } } } }),
    db.placeMove.findMany({ where: { OR: [{ entityId: place.id }, { toId: place.id }] }, orderBy: { at: 'desc' }, take: 20 }),
    db.tray.findUnique({ where: { placeId: place.id }, include: { counts: { orderBy: { createdAt: 'desc' }, take: 1 } } }),
  ]);
  const users = await db.user.findMany({ where: { id: { in: moves.map((m) => m.byUserId) } }, select: { id: true, name: true } });

  return NextResponse.json({
    ok: true,
    data: {
      id: place.id,
      path: address(tree, place.id),
      shouldWeighGrams: shouldWeigh(tree, place.id, [...items, ...packets.map((p) => ({ placeId: p.locationId, grossWeightMg: p.grossWeightMg }))]) / 1000,
      lastWeighed: tray?.counts[0] ? { grams: tray.counts[0].scaleMg / 1000, expectedGrams: tray.counts[0].expectedMg / 1000, at: tray.counts[0].createdAt.toISOString() } : null,
      items: items.map((i) => ({ id: i.id, tagNo: i.tagNo, name: i.name, grams: i.grossWeightMg / 1000, quantity: i.quantity, at: i.placeId === place.id ? '' : address(tree, i.placeId) })),
      packets: packets.map((p) => ({ id: p.id, loanNo: p.girviLoan.loanNo, name: p.ornamentType, grams: p.grossWeightMg / 1000 })),
      history: moves.map((m) => ({ at: m.at.toISOString(), how: m.how, note: m.note, by: users.find((u) => u.id === m.byUserId)?.name ?? '' })),
    },
  });
}

async function handlePATCH(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    const body = await req.json();
    const boss = hasCapability(user.role, 'MASTERS_WRITE');
    if (!boss && body.action !== 'move' && body.action !== 'weigh') return NextResponse.json({ ok: false, error: 'Only the owner or a manager can change places' }, { status: 403 });

    if (body.action === 'weigh') {
      const grams = Number(body.grams);
      if (!(grams > 0)) return NextResponse.json({ ok: false, error: 'Enter the weight' }, { status: 400 });
      const result = await db.$transaction((tx) => weighPlace(tx, { placeId: params.id, scaleMg: Math.round(grams * 1000), userId: user.id }));
      const off = result.differenceMg / 1000;
      return NextResponse.json({
        ok: true,
        message: result.verdict === 'MATCHES' ? 'Weight matches' : `Weighs ${Math.abs(off).toFixed(3)} g ${off < 0 ? 'less' : 'more'} than it should${result.likely.length ? `. Look for ${result.likely.join(', ')}` : ''}`,
      });
    }

    await db.$transaction(async (tx) => {
      if (body.action === 'retire') await retirePlace(tx, params.id);
      else if (body.action === 'move') await movePlaceInto(tx, { id: params.id, parentId: body.parentId || null, userId: user.id });
      else await updatePlace(tx, params.id, body);
      await writeLog({ tx, userId: user.id, module: 'INVENTORY', entityType: 'PLACE', entityId: params.id, action: body.action === 'retire' ? 'PLACE_RETIRED' : body.action === 'move' ? 'PLACE_MOVED' : 'PLACE_CHANGED' });
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return fail(error);
  }
}

export const PATCH = guard('STOCK_WRITE', handlePATCH);
