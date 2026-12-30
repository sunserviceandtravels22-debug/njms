import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { writeAuditLog } from '@/server/audit';
import { db } from '@/server/db';
import { LocationType } from '@prisma/client';
import { guard } from '@/server/guard';
import { address, treeOf } from '@/domain/places/places';
import { IN_KEEPING } from '@/server/services/places';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const locations = await db.storageLocation.findMany({
      where: { active: true },
      orderBy: { sortOrder: 'asc' },
    });

    // What is in each place now, not every move ever made
    const [girvi, stock] = await Promise.all([
      db.girviItem.groupBy({ by: ['locationId'], where: { isReleased: false, girviLoan: { handoverState: { not: 'SETTLED' } } }, _count: { _all: true } }),
      db.inventoryItem.groupBy({ by: ['placeId'], where: { status: { in: IN_KEEPING } }, _count: { _all: true } }),
    ]);
    const tree = treeOf(locations);
    const locationCounts = new Map<string, number>();
    for (const g of girvi) if (g.locationId) locationCounts.set(g.locationId, g._count._all);
    for (const i of stock) if (i.placeId) locationCounts.set(i.placeId, (locationCounts.get(i.placeId) ?? 0) + i._count._all);

    const formatted = locations.map((loc) => ({
      id: loc.id,
      name: loc.name,
      // The whole address, for choosing: "Tijori 1 › Daraj 2"
      path: address(tree, loc.id),
      purpose: loc.purpose,
      code: loc.code,
      type: loc.type,
      active: loc.active,
      address: loc.address || null,
      requiresPinIn: loc.requiresPinIn,
      requiresPinOut: loc.requiresPinOut,
      itemCount: locationCounts.get(loc.id) || 0,
    }));

    return NextResponse.json({ ok: true, data: formatted });
  } catch (error: any) {
    console.error('Fetch locations error:', error);
    return NextResponse.json({ ok: false, error: 'Failed to fetch storage locations' }, { status: 500 });
  }
}

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { name, type = 'VAULT', address, requiresPinIn = false, requiresPinOut = false } = body;

    if (!name || !name.trim()) {
      return NextResponse.json({ ok: false, error: 'Location name is required' }, { status: 400 });
    }

    const newLoc = await db.storageLocation.create({
      data: {
        name: name.trim(),
        type: type as LocationType,
        address: address?.trim() || null,
        requiresPinIn: !!requiresPinIn,
        requiresPinOut: !!requiresPinOut,
        active: true,
      },
    });

    await writeAuditLog({
      userId: user.id,
      action: 'CREATE_STORAGE_LOCATION',
      entity: 'StorageLocation',
      entityId: newLoc.id,
      after: newLoc,
    });

    return NextResponse.json({ ok: true, data: newLoc });
  } catch (error: any) {
    console.error('Create location error:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Failed to create storage location' }, { status: 500 });
  }
}

export const POST = guard('MASTERS_WRITE', handlePOST);
