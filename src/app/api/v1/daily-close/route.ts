import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { paiseToRupees, rupeesToPaise } from '@/domain/money';
import { mgToGrams } from '@/domain/weight';
import { PinGate } from '@/server/auth/pinGate';
import { GlPostingService } from '@/server/services/glPosting';
import { writeLog } from '@/server/services/activityLog';
import { Direction, PayMode } from '@prisma/client';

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

    const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const todayDate = new Date(todayStr);

    const [
      cashPayments,
      inStockItems,
      pendingHandovers,
      waitingQueueCount,
      openCriticalAlerts,
      latestBackup,
      closedTodayLog,
    ] = await Promise.all([
      db.payment.findMany({
        where: { mode: PayMode.CASH, reversedOfId: null },
        select: { direction: true, amountPaise: true },
      }),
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

    let bookCashPaise = 0n;
    for (const p of cashPayments) {
      bookCashPaise += p.direction === Direction.IN ? p.amountPaise : -p.amountPaise;
    }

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
        isLockedToday: Boolean(closedTodayLog),
        lockedSummary: closedTodayLog?.after || null,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message || 'Failed to compute daily checklist' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const {
      countedCashRupees,
      bookCashRupees,
      differenceReason = '',
      metalVerified = false,
      packetsVerified = false,
      backupVerified = false,
      ownerPin,
    } = body;

    if (!metalVerified || !packetsVerified) {
      return NextResponse.json(
        { ok: false, error: 'Confirm both Metal Stock & Girvi Packet checklists before closing the day.' },
        { status: 400 }
      );
    }

    const countedPaise = rupeesToPaise(parseFloat(countedCashRupees) || 0);
    const bookPaise = rupeesToPaise(parseFloat(bookCashRupees) || 0);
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

    const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const todayDate = new Date(todayStr);

    await db.$transaction(async (tx) => {
      if (diffPaise !== 0n) {
        const absDiff = diffPaise > 0n ? diffPaise : -diffPaise;
        await GlPostingService.postJournalEntry(tx, {
          journalDate: todayDate,
          refType: 'DAILY_CLOSE_DIFF',
          refId: todayStr,
          narration: `Daily Cash Close Difference (${differenceReason.trim()})`,
          createdById: user.id,
          lines:
            diffPaise > 0n
              ? [
                  { accountCode: '1001', debitPaise: absDiff, creditPaise: 0n },
                  { accountCode: '4007', debitPaise: 0n, creditPaise: absDiff },
                ]
              : [
                  { accountCode: '4007', debitPaise: absDiff, creditPaise: 0n },
                  { accountCode: '1001', debitPaise: 0n, creditPaise: absDiff },
                ],
        });
      }

      await writeLog({
        module: 'CASHBOOK',
        entityType: 'DAILY_CLOSE',
        entityId: todayStr,
        action: 'DAILY_CLOSE_LOCKED',
        businessDate: todayDate,
        reasonText: differenceReason.trim() || 'Exact match',
        after: {
          date: todayStr,
          bookCashRupees: Number(bookCashRupees),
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
    });

    return NextResponse.json({
      ok: true,
      message: `Day ${todayStr} closed and locked cleanly!`,
    });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message || 'Failed to lock daily close' }, { status: 500 });
  }
}
