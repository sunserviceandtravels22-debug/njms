import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { paiseToRupees, rupeesToPaise } from '@/domain/money';
import { mgToGrams } from '@/domain/weight';
import { PinGate } from '@/server/auth/pinGate';
import { cashInHandPaise, dayBefore, postCashDifference, setClosedThrough, todayInIndia } from '@/server/services/dayClose';
import { getPeriodLockConfig } from '@/server/services/periodLock';
import { writeLog } from '@/server/services/activityLog';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

/**
 * M14 (HOM-04): Opening & Closing Checklist
 * 4-Part Daily Reconciliation:
 *  1) Book Cash vs Physical Denomination Count
 *  2) Live Pure Gold & Silver Stock / Held Metal Position
 *  3) Pending Customer Handovers & Vendor Recalls / Overdue Packets
 *  4) Open Critical Exceptions & Latest Backup Verification
 */
export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const todayStr = todayInIndia();
    const todayDate = new Date(todayStr);

    const [
      bookCashPaise,
      inStockItems,
      pendingHandovers,
      waitingQueueCount,
      openCriticalAlerts,
      latestBackup,
      closedTodayLog,
    ] = await Promise.all([
      cashInHandPaise(db, todayStr),
      db.inventoryItem.findMany({
        where: { status: 'IN_STOCK' },
        select: { metal: true, netWeightMg: true, purityPpt: true },
      }),
      db.girviLoan.count({
        where: { handoverState: { in: ['PAID_AWAITING_RELEASE', 'READY_TO_HAND_OVER'] } },
      }),
      db.repledgeLink.count({
        where: { recallStatus: { in: ['REQUESTED', 'REPAYING', 'IN_TRANSIT'] }, returnedOn: null },
      }),
      db.alertInstance.count({
        where: { status: 'OPEN', severity: 'CRITICAL' },
      }),
      db.backupAuditLog.findFirst({ orderBy: { createdAt: 'desc' } }),
      db.activityLog.findFirst({
        where: {
          action: 'DAILY_CLOSE_LOCKED',
          businessDate: todayDate,
        },
        orderBy: { at: 'desc' },
      }),
    ]);

    const [lock, openedLog] = await Promise.all([
      getPeriodLockConfig(),
      db.activityLog.findFirst({ where: { action: 'DAILY_OPEN', businessDate: todayDate } }),
    ]);
    const isLockedToday = Boolean(lock.closedThroughDate && lock.closedThroughDate >= todayStr);

    let goldItems = 0;
    let goldFineMg = 0;
    let silverItems = 0;
    let silverFineMg = 0;
    for (const item of inStockItems) {
      const fineMg = Math.round(((item.netWeightMg || 0) * (item.purityPpt || 916)) / 1000);
      if (item.metal === 'SILVER') {
        silverItems += 1;
        silverFineMg += fineMg;
      } else {
        goldItems += 1;
        goldFineMg += fineMg;
      }
    }

    return NextResponse.json({
      ok: true,
      data: {
        date: todayStr,
        bookCashRupees: paiseToRupees(bookCashPaise),
        metalPosition: {
          goldItems,
          goldFineGrams: mgToGrams(goldFineMg),
          silverItems,
          silverFineGrams: mgToGrams(silverFineMg),
        },
        packetsChecklist: {
          pendingCustomerHandovers: pendingHandovers,
          vendorWaitingQueue: waitingQueueCount,
        },
        exceptionsCount: openCriticalAlerts,
        latestBackup: latestBackup
          ? {
              fileName: latestBackup.fileName,
              createdAt: latestBackup.createdAt.toISOString(),
              status: latestBackup.status,
            }
          : null,
        isLockedToday,
        lockedSummary: isLockedToday ? closedTodayLog?.after || null : null,
        closedThroughDate: lock.closedThroughDate ?? null,
        openedSummary: openedLog?.after || null,
        canReopen: user.role === 'OWNER' && Boolean(lock.closedThroughDate),
      },
    });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message || 'Failed to compute daily checklist' }, { status: 500 });
  }
}

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const {
      action = 'CLOSE',
      countedCashRupees,
      differenceReason = '',
      metalVerified = false,
      packetsVerified = false,
      backupVerified = false,
      ownerPin,
    } = body;

    const opening = action === 'OPEN';
    if (!opening && (!metalVerified || !packetsVerified)) {
      return NextResponse.json(
        { ok: false, error: 'Confirm both Metal Stock & Girvi Packet checklists before closing the day.' },
        { status: 400 }
      );
    }

    const todayStr = todayInIndia();
    const todayDate = new Date(todayStr);
    const lock = await getPeriodLockConfig();
    if (lock.closedThroughDate && lock.closedThroughDate >= todayStr) {
      return NextResponse.json({ ok: false, error: 'Today is already closed' }, { status: 400 });
    }
    if (opening && (await db.activityLog.findFirst({ where: { action: 'DAILY_OPEN', businessDate: todayDate } }))) {
      return NextResponse.json({ ok: false, error: 'Today is already opened' }, { status: 400 });
    }

    const countedPaise = rupeesToPaise(parseFloat(countedCashRupees) || 0);
    const bookPaise = await cashInHandPaise(db, todayStr);
    const diffPaise = countedPaise - bookPaise;

    if (diffPaise !== 0n && !differenceReason.trim()) {
      return NextResponse.json(
        { ok: false, error: 'Cash drawer mismatch detected. Enter reason / remarks before locking day.' },
        { status: 400 }
      );
    }

    if (diffPaise !== 0n) {
      const pinRes = await PinGate.authorize({
        currentUser: user as any,
        requiredTier: 'MANAGER',
        pin: ownerPin,
      });
      if (!pinRes.authorized) {
        return NextResponse.json(
          { ok: false, error: pinRes.error || 'Manager/Owner PIN required to close day with cash difference.' },
          { status: 403 }
        );
      }
    }

    await db.$transaction(async (tx) => {
      await postCashDifference(tx, diffPaise, todayStr, differenceReason.trim(), user.id);

      await writeLog({
        module: 'CASHBOOK',
        entityType: 'DAILY_CLOSE',
        entityId: todayStr,
        action: opening ? 'DAILY_OPEN' : 'DAILY_CLOSE_LOCKED',
        businessDate: todayDate,
        reasonText: differenceReason.trim() || 'Exact match',
        after: {
          date: todayStr,
          bookCashRupees: paiseToRupees(bookPaise),
          countedCashRupees: Number(countedCashRupees),
          differenceRupees: paiseToRupees(diffPaise),
          metalVerified,
          packetsVerified,
          backupVerified,
          closedBy: user.name,
        },
        userId: user.id,
        tx,
      });

      // Lock last, after the difference is posted
      if (!opening) await setClosedThrough(tx, todayStr, user.id);
    });

    return NextResponse.json({
      ok: true,
      message: opening ? `Day ${todayStr} opened.` : `Day ${todayStr} closed and locked.`,
    });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message || 'Failed to lock daily close' }, { status: 500 });
  }
}

/** Owner only: open the last closed day again. */
async function handleDELETE(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || user.role !== 'OWNER') {
      return NextResponse.json({ ok: false, error: 'Only the owner can reopen a day' }, { status: 403 });
    }
    const reason = (new URL(req.url).searchParams.get('reason') || '').trim();
    if (!reason) return NextResponse.json({ ok: false, error: 'Give a reason for reopening' }, { status: 400 });

    const { closedThroughDate } = await getPeriodLockConfig();
    if (!closedThroughDate) return NextResponse.json({ ok: false, error: 'No day is closed' }, { status: 400 });

    await db.$transaction(async (tx) => {
      await setClosedThrough(tx, dayBefore(closedThroughDate), user.id);
      await writeLog({
        module: 'CASHBOOK',
        entityType: 'DAILY_CLOSE',
        entityId: closedThroughDate,
        action: 'DAILY_CLOSE_REOPENED',
        businessDate: new Date(closedThroughDate),
        reasonText: reason,
        userId: user.id,
        tx,
      });
    });
    return NextResponse.json({ ok: true, message: `Day ${closedThroughDate} reopened.` });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message || 'Failed to reopen' }, { status: 500 });
  }
}

export const POST = guard('CASH_ENTRY', handlePOST, { once: true });
export const DELETE = guard('CASH_ENTRY', handleDELETE);
