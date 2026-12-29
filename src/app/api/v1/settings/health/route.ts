// Implements: FR-PLT-10 | Screen: S-90 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §3
// Is the shop's data in order: do the books balance, when was the last backup, what changed lately.
import { NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { guard } from '@/server/guard';
import { unbookedStock } from '@/server/services/profit';
import { restateCost } from '@/server/services/stockIntake';

export const dynamic = 'force-dynamic';

async function handleGET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  const [sums, lastBackup, changes, noCost] = await Promise.all([
    db.glLine.aggregate({ _sum: { debitPaise: true, creditPaise: true } }),
    db.backupAuditLog.findFirst({ orderBy: { createdAt: 'desc' } }),
    db.activityLog.findMany({ where: { action: 'UPDATE_SETTING' }, orderBy: { id: 'desc' }, take: 10 }),
    db.inventoryItem.count({ where: { status: 'IN_STOCK', costPaise: null, ownership: 'OWNED' } }),
  ]);
  const users = await db.user.findMany({ where: { id: { in: changes.map((c) => c.userId).filter(Boolean) as string[] } }, select: { id: true, name: true } });

  return NextResponse.json({
    ok: true,
    data: {
      booksBalance: (sums._sum.debitPaise ?? 0n) === (sums._sum.creditPaise ?? 0n),
      lastBackup: lastBackup ? lastBackup.createdAt.toISOString() : null,
      stockWithoutCost: noCost,
      stockNotInBooks: (await unbookedStock()).length,
      changes: changes.map((c) => ({
        id: c.id.toString(),
        at: c.at.toISOString(),
        by: users.find((u) => u.id === c.userId)?.name ?? 'Unknown',
        setting: c.entityId,
      })),
    },
  });
}

/** Enter into the stock account the cost of pieces added before stock was booked. */
async function handlePOST() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  const done = await db.$transaction(
    async (tx) => {
      const items = await unbookedStock(tx);
      for (const item of items) await restateCost(tx, item, user.id);
      return items.length;
    },
    { timeout: 60_000 },
  );
  return NextResponse.json({ ok: true, message: `${done} items entered in the stock account` });
}

export const GET = guard('EDIT_RATES_SETTINGS', handleGET);
export const POST = guard('EDIT_RATES_SETTINGS', handlePOST, { once: true });
