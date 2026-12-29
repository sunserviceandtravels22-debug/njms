// Implements: FR-CRD-04 | Screen: S-40 | Doc: docs/plans/2026-12-29-part8-udhari-khata.md §4, §9
// Every change to an udhari account after it is opened: money received, waived, reversed,
// a cheque cleared or bounced, and new terms. Call inside one transaction.
import { Direction, FlowKind, PayMode, PayRefType, Prisma, type CreditPayment } from '@prisma/client';
import { splitPayment, type SplitChoice } from '@/domain/credit/allocate';
import { todayInIndia } from '@/domain/dates';
import { postEntry, postUdhariReceipt, reverseEntries } from '@/server/services/accounting';
import { writeLog } from '@/server/services/activityLog';
import { glAccountForPayMode } from '@/server/services/girviCompliance';
import { earlierTerms, livePayments, udhariInterest } from '@/server/services/udhariDue';
import { unsettle } from '@/server/services/cashEntries';
import { dayNumber } from '@/server/services/numbers';

type Tx = Prisma.TransactionClient;

export class UdhariError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

export const TENDER_MODES = ['CASH', 'UPI', 'BANK', 'CARD', 'CHEQUE'] as const;
const CHOICES: SplitChoice[] = ['INTEREST_FIRST', 'PRINCIPAL_FIRST', 'INTEREST_ONLY', 'PRINCIPAL_ONLY', 'CUSTOM_SPLIT'];
const COMPOUNDING = ['SIMPLE', 'COMPOUND_MONTHLY', 'COMPOUND_HALF_YEARLY', 'COMPOUND_YEARLY'];
const TRIGGERS = ['AFTER_PROMISE_DATE', 'FROM_SALE_DATE', 'RETROACTIVE_FROM_SALE_DATE', 'CUSTOM_START_DATE'];

const iso = (d: Date) => d.toISOString().slice(0, 10);
const rupeesOf = (p: bigint) => Number(p) / 100;

export function validDate(value: unknown, label: string): string {
  const s = String(value ?? '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s)) || iso(new Date(s)) !== s) {
    throw new UdhariError(`Enter a valid ${label}`);
  }
  return s;
}

/** The account, held so that two saves cannot both work from the same balance. */
export async function lockedCredit(tx: Tx, creditId: string) {
  await tx.$queryRaw(Prisma.sql`SELECT id FROM CustomerCredit WHERE id = ${creditId} FOR UPDATE`);
  const credit = await tx.customerCredit.findUnique({
    where: { id: creditId },
    include: { customer: true, payments: true },
  });
  if (!credit) throw new UdhariError('Credit account not found', 404);
  return credit;
}

export interface ReceiveInput {
  creditId: string;
  userId: string;
  isOwner: boolean;
  roundOffPaise: bigint; // interest anyone may waive on one account
  choice: string;
  amountPaise?: bigint;
  interestPaise?: bigint;
  principalPaise?: bigint;
  waivePaise?: bigint;
  date?: string;
  mode?: string;
  chequeNo?: string | null;
  settlementNote?: string | null;
  notes?: string | null;
  fundAccountId?: string | null;
}

export async function receivePayment(tx: Tx, input: ReceiveInput) {
  const choice = (input.choice || 'INTEREST_FIRST') as SplitChoice;
  if (!CHOICES.includes(choice)) throw new UdhariError('Unknown way of splitting the payment');
  const tender = String(input.mode || 'CASH');
  if (!(TENDER_MODES as readonly string[]).includes(tender)) throw new UdhariError('Choose how the money was paid');
  const cheque = tender === 'CHEQUE';
  const mode = (cheque ? 'BANK' : tender) as PayMode;
  if (cheque && !input.chequeNo?.trim()) throw new UdhariError('Enter the cheque number');

  const credit = await lockedCredit(tx, input.creditId);
  if (credit.status === 'CLOSED') throw new UdhariError('This udhari is already fully settled');

  const date = validDate(input.date || todayInIndia(), 'payment date');
  if (date > todayInIndia()) throw new UdhariError('A payment cannot be dated in the future');
  if (date < iso(credit.agreementDate)) throw new UdhariError(`The udhari was given on ${iso(credit.agreementDate)}. A payment cannot be before that`);
  const live = livePayments(credit.payments);
  const latest = live.reduce((m, p) => (iso(p.paymentDate) > m ? iso(p.paymentDate) : m), '');
  if (date < latest) throw new UdhariError(`A later payment (${latest}) is already entered. Reverse it first, or date this one on or after it`);

  const writtenOff = credit.status === 'WRITTEN_OFF';
  let split: { receivedPaise: bigint; interestPaise: bigint; principalPaise: bigint; advancePaise: bigint; waivedPaise: bigint; interestLeftPaise: bigint; principalLeftPaise: bigint };
  let suggested = 0n;

  if (writtenOff) {
    // Money coming back after a write-off
    const received = input.amountPaise ?? (input.interestPaise ?? 0n) + (input.principalPaise ?? 0n);
    if (received <= 0n) throw new UdhariError('Enter the amount received');
    if ((input.waivePaise ?? 0n) > 0n) throw new UdhariError('Nothing is left to waive on a written-off udhari');
    const lost = credit.writtenOffPaise > 0n ? credit.writtenOffPaise : credit.principalPaise - credit.paidPrincipalPaise;
    const back = live.filter((p) => p.paymentType === 'RECOVERY').reduce((n, p) => n + p.principalPaise, 0n);
    const left = lost > back ? lost - back : 0n;
    const principal = received < left ? received : left;
    split = { receivedPaise: received, interestPaise: 0n, principalPaise: principal, advancePaise: received - principal, waivedPaise: 0n, interestLeftPaise: 0n, principalLeftPaise: 0n };
  } else {
    suggested = udhariInterest(credit, date).accruedInterestPaise;
    const result = splitPayment({
      choice,
      principalDuePaise: credit.outstandingPrincipalPaise,
      interestDuePaise: suggested,
      amountPaise: input.amountPaise,
      interestPaise: input.interestPaise,
      principalPaise: input.principalPaise,
      waivePaise: input.waivePaise,
    });
    if (!result.ok) throw new UdhariError(result.error);
    split = result.split;
    const waivedBefore = live.reduce((n, p) => n + p.waivedInterestPaise, 0n);
    if (split.waivedPaise > 0n && !input.isOwner && waivedBefore + split.waivedPaise > input.roundOffPaise) {
      throw new UdhariError(`Only the owner can waive more than ₹${rupeesOf(input.roundOffPaise)} on one udhari`, 403);
    }
  }

  let cashbookPaymentId: string | null = null;
  if (split.receivedPaise > 0n) {
    const cash = await tx.payment.create({
      data: {
        businessDate: new Date(date),
        refType: PayRefType.CREDIT,
        refId: credit.id,
        direction: Direction.IN,
        flowKind: FlowKind.CREDIT_COLLECTION,
        mode,
        amountPaise: split.receivedPaise,
        fundAccountId: input.fundAccountId || null,
        party: credit.customer.name,
        createdById: input.userId,
      },
    });
    cashbookPaymentId = cash.id;
    if (writtenOff) {
      // Takes back part of the loss instead of the udhari, which is already off the books
      await postEntry(tx, {
        date: new Date(date),
        refType: 'UDHARI_RECEIPT',
        refId: cash.id,
        narration: `Recovered on written-off udhari ${credit.creditNo}`,
        userId: input.userId,
        lines: [
          { accountCode: glAccountForPayMode(mode), debitPaise: split.receivedPaise, creditPaise: 0n },
          { accountCode: '4002', debitPaise: 0n, creditPaise: split.principalPaise },
          { accountCode: '2007', debitPaise: 0n, creditPaise: split.advancePaise },
        ],
      });
    } else {
      await postUdhariReceipt(tx, {
        refId: cash.id,
        date: new Date(date),
        userId: input.userId,
        mode,
        principalPaise: split.principalPaise,
        interestPaise: split.interestPaise,
        advancePaise: split.advancePaise,
      });
    }
  }

  const receiptNo = await dayNumber(tx, 'RCT', 'udhari_receipt', date);
  const payment = await tx.creditPayment.create({
    data: {
      creditId: credit.id,
      paymentDate: new Date(date),
      amountPaise: split.receivedPaise,
      principalPaise: split.principalPaise,
      interestPaise: split.interestPaise,
      advancePaise: split.advancePaise,
      suggestedInterestPaise: suggested,
      waivedInterestPaise: split.waivedPaise,
      paymentType: writtenOff ? 'RECOVERY' : choice,
      settlementNote: input.settlementNote?.trim() || null,
      paymentMode: mode,
      chequeNo: cheque ? input.chequeNo!.trim().slice(0, 40) : null,
      chequeStatus: cheque ? 'PENDING' : null,
      cashbookPaymentId,
      fundAccountId: input.fundAccountId || null,
      receiptNo,
      notes: input.notes?.trim() || null,
      byUserId: input.userId,
    },
  });

  const closed = !writtenOff && split.principalLeftPaise === 0n && split.interestLeftPaise === 0n;
  const updatedCredit = await tx.customerCredit.update({
    where: { id: credit.id },
    data: {
      paidPrincipalPaise: { increment: split.principalPaise },
      paidInterestPaise: { increment: split.interestPaise },
      ...(writtenOff
        ? {}
        : { outstandingPrincipalPaise: split.principalLeftPaise, status: closed ? 'CLOSED' : 'PARTIAL' }),
    },
    include: { customer: true, payments: { orderBy: { paymentDate: 'desc' } } },
  });

  await writeLog({
    tx,
    userId: input.userId,
    module: 'UDHARI',
    entityType: 'CUSTOMER_CREDIT',
    entityId: credit.id,
    action: writtenOff ? 'UDHARI_RECOVERED' : 'UDHARI_PAYMENT',
    after: {
      creditNo: credit.creditNo,
      receiptNo,
      received: rupeesOf(split.receivedPaise),
      principal: rupeesOf(split.principalPaise),
      interest: rupeesOf(split.interestPaise),
      waived: rupeesOf(split.waivedPaise),
      advance: rupeesOf(split.advancePaise),
    },
  });

  return { creditPayment: payment, updatedCredit, split };
}

/** The cash book line a receipt was posted under. Older receipts do not carry its id. */
async function cashLine(tx: Tx, payment: CreditPayment) {
  if (payment.cashbookPaymentId) return tx.payment.findUnique({ where: { id: payment.cashbookPaymentId } });
  return tx.payment.findFirst({
    where: {
      refType: PayRefType.CREDIT,
      refId: payment.creditId,
      direction: Direction.IN,
      amountPaise: payment.amountPaise,
      mode: payment.paymentMode,
      businessDate: payment.paymentDate,
      reversedOfId: null,
    },
    orderBy: { createdAt: 'desc' },
  });
}

/** Undo a receipt: the entry stays on record, the money and the accounts are taken back. */
export async function reversePayment(tx: Tx, input: { creditId: string; paymentId: string; userId: string; reason: string }) {
  const reason = input.reason?.trim();
  if (!reason) throw new UdhariError('Give a reason for reversing this receipt');
  const credit = await lockedCredit(tx, input.creditId);
  const payment = credit.payments.find((p) => p.id === input.paymentId);
  if (!payment) throw new UdhariError('Receipt not found', 404);
  if (payment.reversedAt) throw new UdhariError('This receipt is already reversed');

  if (payment.amountPaise > 0n) {
    const cash = await cashLine(tx, payment);
    if (!cash) throw new UdhariError('The cash book line for this receipt was not found, so it cannot be reversed here');
    const alreadyCancelled = await tx.payment.findFirst({ where: { reversedOfId: cash.id } });
    if (!alreadyCancelled) {
      await tx.payment.create({
        data: {
          businessDate: new Date(todayInIndia()),
          refType: PayRefType.CREDIT,
          refId: credit.id,
          direction: Direction.OUT,
          flowKind: FlowKind.CREDIT_COLLECTION,
          mode: cash.mode,
          amountPaise: cash.amountPaise,
          fundAccountId: cash.fundAccountId,
          reversedOfId: cash.id,
          createdById: input.userId,
        },
      });
      await reverseEntries(tx, 'UDHARI_RECEIPT', cash.id, input.userId, reason);
      await unsettle(tx, cash, input.userId);
    }
  }

  await tx.creditPayment.update({
    where: { id: payment.id },
    data: { reversedAt: new Date(), reversedById: input.userId, reversalReason: reason.slice(0, 255) },
  });

  if (credit.status === 'WRITTEN_OFF') {
    await tx.customerCredit.update({
      where: { id: credit.id },
      data: { paidPrincipalPaise: { decrement: payment.principalPaise } },
    });
  } else {
    const rest = livePayments(credit.payments).filter((p) => p.id !== payment.id);
    await tx.customerCredit.update({
      where: { id: credit.id },
      data: {
        paidPrincipalPaise: { decrement: payment.principalPaise },
        paidInterestPaise: { decrement: payment.interestPaise },
        outstandingPrincipalPaise: { increment: payment.principalPaise },
        status: rest.length ? 'PARTIAL' : 'OPEN',
      },
    });
  }

  await writeLog({
    tx,
    userId: input.userId,
    module: 'UDHARI',
    entityType: 'CUSTOMER_CREDIT',
    entityId: credit.id,
    action: 'UDHARI_PAYMENT_REVERSED',
    severity: 'WARN',
    reasonText: reason,
    after: { creditNo: credit.creditNo, receiptNo: payment.receiptNo, amount: rupeesOf(payment.amountPaise) },
  });
}

export async function settleCheque(tx: Tx, input: { creditId: string; paymentId: string; userId: string; status: string }) {
  if (input.status !== 'CLEARED' && input.status !== 'BOUNCED') throw new UdhariError('Mark the cheque cleared or bounced');
  const credit = await lockedCredit(tx, input.creditId);
  const payment = credit.payments.find((p) => p.id === input.paymentId);
  if (!payment) throw new UdhariError('Receipt not found', 404);
  if (payment.chequeStatus !== 'PENDING' || payment.reversedAt) throw new UdhariError('This cheque is not waiting to clear');
  if (input.status === 'BOUNCED') {
    await reversePayment(tx, { ...input, reason: `Cheque ${payment.chequeNo} bounced` });
  }
  await tx.creditPayment.update({ where: { id: payment.id }, data: { chequeStatus: input.status } });
}

export interface TermsInput {
  chargeInterestIfOverdue?: unknown;
  ratePerMonthPct?: unknown;
  compoundingMode?: unknown;
  interestStartTrigger?: unknown;
  customInterestStartDate?: unknown;
  promiseDate?: unknown;
  gracePeriodDays?: unknown;
  notes?: unknown;
}

/**
 * New terms apply from today; the days before keep the terms they had. On the day the
 * udhari was entered, a change is a correction and replaces the terms outright.
 */
export async function changeTerms(tx: Tx, creditId: string, userId: string, input: TermsInput) {
  const c = await lockedCredit(tx, creditId);
  if (c.status === 'CLOSED' || c.status === 'WRITTEN_OFF') throw new UdhariError('The terms of a closed udhari cannot be changed');

  const rate = input.ratePerMonthPct === undefined ? Number(c.ratePerMonthPct) : Number(input.ratePerMonthPct);
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) throw new UdhariError('The rate must be between 0 and 100% a month');
  const compoundingMode = String(input.compoundingMode || c.compoundingMode);
  if (!COMPOUNDING.includes(compoundingMode)) throw new UdhariError('Unknown compounding method');
  const trigger = String(input.interestStartTrigger || c.interestStartTrigger);
  if (!TRIGGERS.includes(trigger)) throw new UdhariError('Choose from when interest starts');
  const custom =
    input.customInterestStartDate === undefined
      ? c.customInterestStartDate
      : input.customInterestStartDate
        ? new Date(validDate(input.customInterestStartDate, 'interest start date'))
        : null;
  if (trigger === 'CUSTOM_START_DATE' && !custom) throw new UdhariError('Enter the date interest starts');
  const promise = input.promiseDate ? new Date(validDate(input.promiseDate, 'due date')) : c.promiseDate;
  if (iso(promise) < iso(c.agreementDate)) throw new UdhariError('The due date cannot be before the udhari was given');
  const grace = input.gracePeriodDays === undefined ? c.gracePeriodDays : Number(input.gracePeriodDays);
  if (!Number.isInteger(grace) || grace < 0 || grace > 3650) throw new UdhariError('Grace days must be 0 or more');

  const next = {
    chargeInterestIfOverdue: input.chargeInterestIfOverdue === undefined ? c.chargeInterestIfOverdue : Boolean(input.chargeInterestIfOverdue),
    ratePerMonthPct: rate,
    compoundingMode,
    interestStartTrigger: trigger,
    interestPolicy:
      trigger === 'FROM_SALE_DATE'
        ? 'IMMEDIATE_MONTHLY_INTEREST'
        : trigger === 'RETROACTIVE_FROM_SALE_DATE'
          ? 'RETROACTIVE_FROM_SALE_DATE'
          : 'INTEREST_FREE_IF_ON_TIME',
    customInterestStartDate: custom,
    promiseDate: promise,
    gracePeriodDays: grace,
  };

  const old = {
    chargeInterestIfOverdue: c.chargeInterestIfOverdue,
    ratePerMonthPct: Number(c.ratePerMonthPct),
    compoundingMode: c.compoundingMode,
    interestStartTrigger: c.interestStartTrigger,
    interestPolicy: c.interestPolicy,
    customInterestStartDate: c.customInterestStartDate ? iso(c.customInterestStartDate) : null,
    promiseDate: iso(c.promiseDate),
    gracePeriodDays: c.gracePeriodDays,
  };
  const comparable = { ...next, customInterestStartDate: custom ? iso(custom) : null, promiseDate: iso(promise) };
  const changed = (Object.keys(old) as (keyof typeof old)[]).some((k) => old[k] !== comparable[k]);

  const today = todayInIndia();
  const history = earlierTerms(c);
  const enteredToday = todayInIndia(c.createdAt) === today;
  if (changed && !enteredToday && !history.some((t) => t.until === today)) {
    history.push({ until: today, ...old } as (typeof history)[number]);
  }

  const updated = await tx.customerCredit.update({
    where: { id: c.id },
    data: {
      ...next,
      termsHistory: history.length ? JSON.stringify(history) : null,
      notes: input.notes !== undefined ? String(input.notes || '').trim() || null : c.notes,
    },
  });

  await writeLog({
    tx,
    userId,
    module: 'UDHARI',
    entityType: 'CUSTOMER_CREDIT',
    entityId: c.id,
    action: 'UDHARI_TERMS_CHANGED',
    before: old,
    after: comparable,
  });
  return updated;
}
