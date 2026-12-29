import { billedItems } from '@/server/services/itemLock';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { writeAuditLog } from '@/server/audit';
import { syncStock } from '@/server/services/stockLedger';
import { guard } from '@/server/guard';
import { undoIntake } from '@/server/services/stockIntake';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { ids } = body;

    if (!Array.isArray(ids) || ids.length === 0) {
      return NextResponse.json({ ok: false, error: 'Array of item ids is required' }, { status: 400 });
    }

    const locked = await billedItems(ids.map(String));
    if (locked.length) {
      return NextResponse.json(
        { ok: false, error: 'These are on a bill and cannot be deleted: ' + locked.map((l) => l.label).join(', ') },
        { status: 409 },
      );
    }

    const result = await db.$transaction(
      async (tx) => {
        for (const item of await tx.inventoryItem.findMany({ where: { id: { in: ids } } })) await undoIntake(tx, item, user.id);
        return tx.inventoryItem.deleteMany({ where: { id: { in: ids } } });
      },
      { timeout: 60_000 },
    );

    await syncStock(db, ids, { type: 'REMOVED', userId: user.id, reason: 'Bulk delete' });


    await writeAuditLog({
      userId: user.id,
      action: 'BULK_DELETE_INVENTORY',
      entity: 'InventoryItem',
      entityId: `count:${result.count}`,
      reason: `Purged ${ids.length} items`,
    });

    return NextResponse.json({ ok: true, count: result.count });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message || 'Failed bulk delete' }, { status: 500 });
  }
}

export const POST = guard('STOCK_DELETE', handlePOST);
