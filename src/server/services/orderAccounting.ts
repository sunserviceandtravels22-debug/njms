// Implements: FR-ORD-03 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §30
// Custom order money in the accounts. An advance is money owed back to the customer (2007)
// until the piece is delivered or the order is cancelled.
import type { Prisma } from '@prisma/client';
import { glAccountForPayMode } from '@/server/services/girviCompliance';
import { GlPostingService } from '@/server/services/glPosting';

interface Order {
  orderNo: string;
  advanceDepositPaise: bigint;
}

export async function ensureAdvancePosted(
  tx: Prisma.TransactionClient,
  order: Order,
  userId: string,
  date: Date,
  mode = 'CASH',
) {
  if (order.advanceDepositPaise <= 0n) return;
  // Orders booked before accounts posting existed get their advance entry on first use
  const posted = await tx.glJournal.findFirst({ where: { refType: 'ORDER_ADVANCE', refId: order.orderNo } });
  if (posted) return;
  await GlPostingService.postJournalEntry(tx, {
    journalDate: date,
    refType: 'ORDER_ADVANCE',
    refId: order.orderNo,
    narration: `Advance on order ${order.orderNo}`,
    createdById: userId,
    lines: [
      { accountCode: glAccountForPayMode(mode), debitPaise: order.advanceDepositPaise, creditPaise: 0n },
      { accountCode: '2007', debitPaise: 0n, creditPaise: order.advanceDepositPaise },
    ],
  });
}
