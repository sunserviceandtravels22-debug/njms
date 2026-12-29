// Implements: FR-ACC-01 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §3, §31
// The accounts entry for each money event that has no document service of its own.
import { FlowKind, PayMode, type Prisma } from '@prisma/client';
import { db } from '@/server/db';
import { glAccountForPayMode } from '@/server/services/girviCompliance';
import { GlPostingService, type GlLineInput } from '@/server/services/glPosting';
import { todayInIndia } from '@/server/services/dayClose';

type Tx = Prisma.TransactionClient;

export const CASH_REF = 'CASH_ENTRY';

const moneyAccount = (mode: PayMode | string) => (mode === 'CREDIT' ? '1005' : glAccountForPayMode(mode));

/** The other side of a hand-entered cash or bank line. */
const COUNTER_ACCOUNT: Partial<Record<FlowKind, string>> = {
  EXPENSE: '4006',
  KARIGAR_LABOUR: '4006',
  VENDOR_PAYMENT: '2001',
  OTHER_INCOME: '3005',
  SALE_RECEIPT: '3001',
  CREDIT_COLLECTION: '1005',
  GIRVI_LOAN_OUT: '1006',
  GIRVI_PRINCIPAL_IN: '1006',
  GIRVI_INTEREST_IN: '3003',
  OLD_GOLD_PAYOUT: '4001',
  ORDER_ADVANCE: '2007',
  OWNER_CAPITAL: '2501',
  OWNER_DRAWING: '2501',
  LOAN_TAKEN: '2005',
  LOAN_REPAID: '2005',
  CASH_ADJUSTMENT: '4007',
};

interface Entry {
  date: Date;
  refType: string;
  refId: string;
  narration: string;
  userId: string;
  lines: GlLineInput[];
}

/** Post an entry, dropping empty lines. Does nothing when there is nothing to post. */
export async function postEntry(tx: Tx, entry: Entry) {
  const lines = entry.lines.filter((l) => l.debitPaise > 0n || l.creditPaise > 0n);
  if (lines.length === 0) return;
  await GlPostingService.postJournalEntry(tx, {
    journalDate: entry.date,
    refType: entry.refType,
    refId: entry.refId.slice(0, 40),
    narration: entry.narration,
    createdById: entry.userId,
    lines,
  });
}

const dr = (accountCode: string, paise: bigint): GlLineInput => ({ accountCode, debitPaise: paise, creditPaise: 0n });
const cr = (accountCode: string, paise: bigint): GlLineInput => ({ accountCode, debitPaise: 0n, creditPaise: paise });

/** A line typed into the cashbook: money in or out against what it was for. */
export async function postCashEntry(
  tx: Tx,
  payment: { id: string; businessDate: Date; direction: string; mode: PayMode; flowKind: FlowKind | null; amountPaise: bigint },
  userId: string,
  note?: string,
) {
  const money = moneyAccount(payment.mode);
  // A transfer moves between cash and bank
  const other =
    payment.flowKind === 'TRANSFER'
      ? money === '1001'
        ? '1002'
        : '1001'
      : (payment.flowKind && COUNTER_ACCOUNT[payment.flowKind]) || '2999';
  const incoming = payment.direction === 'IN';
  await postEntry(tx, {
    date: payment.businessDate,
    refType: CASH_REF,
    refId: payment.id,
    narration: note || `Cash book ${incoming ? 'receipt' : 'payment'}`,
    userId,
    lines: [dr(incoming ? money : other, payment.amountPaise), cr(incoming ? other : money, payment.amountPaise)],
  });
}

/** Opposite entries for everything posted under one reference. Old entries stay. */
export async function reverseEntries(tx: Tx, refType: string, refId: string, userId: string, reason: string) {
  const journals = await tx.glJournal.findMany({
    where: { refType, refId: refId.slice(0, 40) },
    include: { lines: { include: { account: true } } },
  });
  for (const j of journals) {
    await postEntry(tx, {
      date: new Date(todayInIndia()),
      refType: `${refType}_REV`.slice(0, 30),
      refId,
      narration: `Reverses ${j.journalNo}: ${reason}`,
      userId,
      lines: j.lines.map((l) => ({ accountCode: l.account.code, debitPaise: l.creditPaise, creditPaise: l.debitPaise })),
    });
  }
}

/** Money received against udhari. Anything above what is owed is held as the customer's advance. */
export async function postUdhariReceipt(
  tx: Tx,
  input: { refId: string; date: Date; userId: string; mode: PayMode; principalPaise: bigint; interestPaise: bigint; advancePaise?: bigint },
) {
  const advance = input.advancePaise ?? 0n;
  await postEntry(tx, {
    date: input.date,
    refType: 'UDHARI_RECEIPT',
    refId: input.refId,
    narration: 'Udhari received',
    userId: input.userId,
    lines: [
      dr(moneyAccount(input.mode), input.principalPaise + input.interestPaise + advance),
      cr('1005', input.principalPaise),
      cr('3006', input.interestPaise),
      cr('2007', advance),
    ],
  });
}

/** Udhari given without a bill: either cash handed over, or goods sold outside billing. */
export async function postUdhariGiven(
  tx: Tx,
  input: { refId: string; date: Date; userId: string; paise: bigint; cashMode?: PayMode | null },
) {
  await postEntry(tx, {
    date: input.date,
    refType: 'UDHARI_GIVEN',
    refId: input.refId,
    narration: input.cashMode ? 'Money lent on udhari' : 'Udhari for goods without a bill',
    userId: input.userId,
    lines: [dr('1005', input.paise), cr(input.cashMode ? moneyAccount(input.cashMode) : '3001', input.paise)],
  });
}

/** Metal bought on a supplier's account (memo sale, purchase lot). Positive raises what is owed. */
export async function postSupplierPurchase(
  tx: Tx,
  input: { refType: string; refId: string; date: Date; userId: string; paise: bigint; account?: string; narration: string },
) {
  const amount = input.paise < 0n ? -input.paise : input.paise;
  const cost = input.account ?? '1003';
  await postEntry(tx, {
    date: input.date,
    refType: input.refType,
    refId: input.refId,
    narration: input.narration,
    userId: input.userId,
    lines: input.paise >= 0n ? [dr(cost, amount), cr('2001', amount)] : [dr('2001', amount), cr(cost, amount)],
  });
}

export const runInTransaction = <T>(work: (tx: Tx) => Promise<T>) => db.$transaction(work, { timeout: 20000 });
