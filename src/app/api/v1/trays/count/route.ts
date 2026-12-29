// Implements: FR-INV-14 | Screen: S-224
// Record a weighing, accept a difference, or mark a piece missing.
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { judge } from '@/domain/inventory/tray';
import { guard } from '@/server/guard';
import { hasCapability } from '@/server/permissions';
import { writeLog } from '@/server/services/activityLog';
import { billedItems } from '@/server/services/itemLock';
import { markMissing } from '@/server/services/stockIntake';
import { recordCount, tolerances } from '@/server/services/trays';

export const dynamic = 'force-dynamic';

const bad = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status });

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return bad('Unauthorized', 401);
    const body = await req.json();

    if (body.action === 'APPROVE') {
      if (!hasCapability(user.role, 'STOCK_WRITE')) return bad('Ask a manager to accept a difference', 403);
      const reason = String(body.reason ?? '').trim();
      if (!reason) return bad('Give the reason for the difference');
      await db.$transaction(async (tx) => {
        const count = await tx.trayCount.update({ where: { id: String(body.countId) }, data: { status: 'APPROVED', reason: reason.slice(0, 255), approvedById: user.id } });
        await writeLog({ tx, userId: user.id, module: 'INVENTORY', entityType: 'TRAY_COUNT', entityId: count.id, action: 'TRAY_DIFFERENCE_ACCEPTED', severity: 'WARN', reasonText: reason, after: { differenceGrams: (count.scaleMg - count.expectedMg) / 1000 } });
      });
      return NextResponse.json({ ok: true, message: 'Difference accepted and recorded' });
    }

    if (body.action === 'MISSING') {
      if (!hasCapability(user.role, 'STOCK_DELETE')) return bad('Only the owner can mark a piece missing', 403);
      const reason = String(body.reason ?? '').trim();
      if (!reason) return bad('Say what happened');
      const item = await db.inventoryItem.findUnique({ where: { id: String(body.itemId) } });
      if (!item || item.status === 'SOLD' || item.status === 'LOST') return bad('This piece is not in stock');
      if ((await billedItems([item.id])).length && item.quantity === 0) return bad('This piece is on a bill');
      await db.$transaction(async (tx) => {
        await markMissing(tx, item, user.id, reason);
        await writeLog({ tx, userId: user.id, module: 'INVENTORY', entityType: 'INVENTORY_ITEM', entityId: item.id, action: 'ITEM_MARKED_MISSING', severity: 'CRITICAL', reasonText: reason, after: { tagNo: item.tagNo, grossGrams: item.grossWeightMg / 1000 } });
      });
      return NextResponse.json({ ok: true, message: `${item.tagNo} marked missing` });
    }

    const grams = Number(body.scaleGrams);
    if (!Number.isFinite(grams) || grams <= 0 || grams > 2_000_000) return bad('Enter what the scale shows, in grams');
    const result = await db.$transaction(async (tx) => {
      const made = await recordCount(tx, { trayId: String(body.trayId), scaleMg: Math.round(grams * 1000), userId: user.id });
      await writeLog({ tx, userId: user.id, module: 'INVENTORY', entityType: 'TRAY_COUNT', entityId: made.count.id, action: 'TRAY_WEIGHED', after: { tray: made.tray.name, scaleGrams: grams, expectedGrams: made.count.expectedMg / 1000 } });
      return made;
    });
    const tol = await tolerances();
    return NextResponse.json({ ok: true, data: judge(result.count.scaleMg, result.count.expectedMg, tol[result.metal]) });
  } catch (error: any) {
    console.error('Tray count error:', error);
    return bad(error?.message === 'Tray not found' ? error.message : 'Could not save', error?.message === 'Tray not found' ? 404 : 500);
  }
}

export const POST = guard('OWN_WORK', handlePOST, { once: true });
