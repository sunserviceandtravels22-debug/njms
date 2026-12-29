// Implements: FR-INV-02 | Screen: S-22
// Take back a batch added by mistake, while none of it has been sold or moved.
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { guard } from '@/server/guard';
import { writeLog } from '@/server/services/activityLog';
import { billedItems } from '@/server/services/itemLock';
import { undoIntake } from '@/server/services/stockIntake';
import { syncStock } from '@/server/services/stockLedger';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    const { batchId } = await req.json();
    const moves = await db.stockMovement.findMany({ where: { refType: 'BULK_ENTRY', refId: String(batchId) }, select: { itemId: true } });
    const ids = [...new Set(moves.map((m) => m.itemId))];
    const items = await db.inventoryItem.findMany({ where: { id: { in: ids } } });
    if (!items.length) return NextResponse.json({ ok: false, error: 'Nothing left from this batch' }, { status: 404 });

    const moved = items.filter((i) => i.status !== 'IN_STOCK');
    const billed = await billedItems(ids);
    if (moved.length || billed.length) {
      return NextResponse.json(
        { ok: false, error: `Some of these have been sold or moved since (${[...billed.map((b) => b.label), ...moved.map((m) => m.tagNo)].slice(0, 5).join(', ')}). Remove the others one by one.` },
        { status: 409 },
      );
    }

    await db.$transaction(
      async (tx) => {
        for (const item of items) await undoIntake(tx, item, user.id);
        await tx.inventoryItem.deleteMany({ where: { id: { in: items.map((i) => i.id) } } });
        await syncStock(tx, items.map((i) => i.id), { type: 'REMOVED', userId: user.id, refType: 'BULK_ENTRY', refId: String(batchId), reason: 'Batch taken back' });
        await writeLog({ tx, userId: user.id, module: 'INVENTORY', entityType: 'STOCK_BATCH', entityId: String(batchId), action: 'STOCK_BATCH_REMOVED', severity: 'WARN', after: { pieces: items.length } });
      },
      { timeout: 60_000 },
    );
    return NextResponse.json({ ok: true, message: `Removed ${items.length} from stock` });
  } catch (error) {
    console.error('Undo stock batch error:', error);
    return NextResponse.json({ ok: false, error: 'Could not take the batch back' }, { status: 500 });
  }
}

export const POST = guard('STOCK_WRITE', handlePOST, { once: true });
