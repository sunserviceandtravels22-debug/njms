// Implements: FR-HOM-04 | Screen: S-04 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §31
// Day open, close and reopen. Cash in hand is worked out here, never taken from the screen.
import { Direction, FlowKind, PayMode, PayRefType, type Prisma } from '@prisma/client';
import { db } from '@/server/db';
import { GlPostingService } from '@/server/services/glPosting';
import { getPeriodLockConfig } from '@/server/services/periodLock';

type Client = Prisma.TransactionClient | typeof db;
const LOCK_KEY = 'accounting.periodLocks';

import { todayInIndia } from '@/domain/dates';
export { todayInIndia };

export const dayBefore = (date: string) =>
  new Date(new Date(`${date}T00:00:00Z`).getTime() - 86_400_000).toISOString().slice(0, 10);

/** Every cash movement up to the date. A reversal is its own opposite row, so all rows are added. */
export async function cashInHandPaise(client: Client, date: string): Promise<bigint> {
  const sums = await client.payment.groupBy({
    by: ['direction'],
    where: { mode: PayMode.CASH, businessDate: { lte: new Date(date) } },
    _sum: { amountPaise: true },
  });
  return sums.reduce((n, s) => {
    const amount = s._sum.amountPaise ?? 0n;
    return s.direction === Direction.IN ? n + amount : n - amount;
  }, 0n);
}

/** Record a counted-cash difference in the cashbook and accounts, so tomorrow starts from the count. */
export async function postCashDifference(
  tx: Prisma.TransactionClient,
  diffPaise: bigint,
  date: string,
  reason: string,
  userId: string,
) {
  if (diffPaise === 0n) return;
  const more = diffPaise > 0n;
  const amount = more ? diffPaise : -diffPaise;
  await tx.payment.create({
    data: {
      businessDate: new Date(date),
      refType: PayRefType.CASHBOOK,
      refId: `DAY-${date}`,
      direction: more ? Direction.IN : Direction.OUT,
      flowKind: FlowKind.CASH_ADJUSTMENT,
      mode: PayMode.CASH,
      amountPaise: amount,
      purpose: more ? 'CORRECTION_IN' : 'CORRECTION_OUT',
      note: `Count difference: ${reason}`.slice(0, 255),
      createdById: userId,
    },
  });
  await GlPostingService.postJournalEntry(tx, {
    journalDate: new Date(date),
    refType: 'DAILY_CLOSE_DIFF',
    refId: date,
    narration: `Cash count difference (${reason})`,
    createdById: userId,
    lines: [
      { accountCode: more ? '1001' : '4007', debitPaise: amount, creditPaise: 0n },
      { accountCode: more ? '4007' : '1001', debitPaise: 0n, creditPaise: amount },
    ],
  });
}

export async function setClosedThrough(tx: Prisma.TransactionClient, date: string, userId: string) {
  const current = await getPeriodLockConfig(tx);
  const value = { ...current, closedThroughDate: date } as unknown as Prisma.InputJsonValue;
  await tx.setting.upsert({
    where: { key: LOCK_KEY },
    update: { value, updatedById: userId },
    create: { key: LOCK_KEY, value, updatedById: userId },
  });
}
