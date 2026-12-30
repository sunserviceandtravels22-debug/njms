// Implements: FR-INV-08 | Screen: S-27 | Doc: docs/plans/2026-12-30-part10d-stock-places.md §8
// Where is it? By tag, HUID or name.
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { placeTree, whereIs } from '@/server/services/places';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  if (!(await getSessionUser())) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  const q = req.nextUrl.searchParams.get('q')?.trim() ?? '';
  if (q.length < 2) return NextResponse.json({ ok: true, data: [] });
  const items = await db.inventoryItem.findMany({
    where: { OR: [{ tagNo: { contains: q } }, { sku: { contains: q } }, { huid: { contains: q } }, { name: { contains: q } }] },
    orderBy: { tagNo: 'asc' },
    take: 20,
  });
  const where = await whereIs(db, await placeTree(db), items);
  return NextResponse.json({
    ok: true,
    data: items.map((i) => ({ id: i.id, tagNo: i.tagNo, name: i.name, grams: i.grossWeightMg / 1000, placeId: i.placeId, homePlaceId: i.homePlaceId, ...where.get(i.id)! })),
  });
}
