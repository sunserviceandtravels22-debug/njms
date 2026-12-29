import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/server/db';
import { getSessionUser } from '@/server/auth';
import { writeLog } from '@/server/services/activityLog';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

/**
 * Offline mode is intentionally disabled until real idempotent replay dispatchers
 * are implemented and verified for POS, Girvi, and Cashbook.
 * Returning 501 prevents silent data loss where queued records appear "synced"
 * without committing to accounting/metal ledgers.
 */
async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const items = Array.isArray(body.items) ? body.items : [];
    const conflicts: Array<{ clientQueueId: string; conflictReason: string }> = [];

    for (const item of items) {
      const clientQueueId = item?.clientQueueId;
      const operationType = item?.operationType;
      if (!clientQueueId || !operationType) continue;

      const reason = 'OFFLINE_SYNC_DISABLED: Reconnect online and submit transaction directly.';
      conflicts.push({ clientQueueId, conflictReason: reason });

      await db.offlineQueueItem.upsert({
        where: { clientQueueId },
        update: {
          status: 'CONFLICT',
          conflictReason: reason,
        },
        create: {
          clientQueueId,
          operationType,
          payload: item?.payload ?? {},
          terminalId: item?.terminalId || 'COUNTER-1',
          status: 'CONFLICT',
          conflictReason: reason,
        },
      });
    }

    await db.$transaction(async (tx) => {
      await writeLog({
        module: 'SYNC',
        entityType: 'OFFLINE_SYNC',
        entityId: `SYNC-${Date.now()}`,
        action: 'PWA_QUEUE_BLOCKED',
        after: {
          blockedCount: conflicts.length,
          reason: 'OFFLINE_SYNC_DISABLED',
        },
        userId: user.id,
        tx,
      });
    });

    return NextResponse.json(
      {
        ok: false,
        error: 'Offline queue sync is disabled to prevent silent data loss. Please submit transactions while online.',
        syncedCount: 0,
        replayed: [],
        conflicts,
      },
      { status: 501 }
    );
  } catch (error: any) {
    console.error('Offline Queue Sync Error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to process offline queue check' },
      { status: 500 }
    );
  }
}

export const POST = guard('OWN_WORK', handlePOST);
