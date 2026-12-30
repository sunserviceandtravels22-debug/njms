// Implements: FR-GIR-07, FR-GIR-11 | Screen: S-52 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §5
// The one way money is taken on a girvi, so every receipt has a number and can be reversed.
import { Direction, FlowKind, GirviStatus, PayMode, PayRefType, type GirviLoan, type Prisma } from '@prisma/client';
import { todayInIndia } from '@/domain/dates';
import { findActiveVendorHolds, glAccountForPayMode } from '@/server/services/girviCompliance';
import { GlPostingService } from '@/server/services/glPosting';
import { PostingRules } from '@/server/services/postingRules';
import { writeLog } from '@/server/services/activityLog';
import { dayNumber } from '@/server/services/numbers';
import { parsePurityToPctAndPpt } from '@/domain/girvi/girviValuation';

type Tx = Prisma.TransactionClient;

export class GirviError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

const rs = (p: bigint) => `₹${(Number(p) / 100).toLocaleString('en-IN')}`;
const OPEN: GirviStatus[] = [GirviStatus.ACTIVE, GirviStatus.PARTIAL, GirviStatus.OVERDUE];

export const payModeOf = (value: unknown): PayMode => {
  const v = String(value || 'CASH').toUpperCase();
  return v === 'UPI' ? PayMode.UPI : v === 'BANK' ? PayMode.BANK : v === 'CARD' ? PayMode.CARD : PayMode.CASH;
};

export interface GirviMoneyInput {
  loan: GirviLoan;
  principalPaise: bigint;
  interestPaise: bigint;
  interestDuePaise: bigint;
  discountPaise?: bigint;
  mode: PayMode;
  date: Date;
  userId: string;
  note?: string;
  /** The customer pays ahead to get a packet back from a vendor; the loan closes later, at redemption */
  whileWithVendor?: boolean;
  /** No money changes hands: the other side of the entry, e.g. 1008 old metal bought */
  setOffAccount?: string;
}

export async function receiveGirviMoney(tx: Tx, input: GirviMoneyInput) {
  const { loan, principalPaise, interestPaise, mode, date, userId } = input;
  const discount = input.discountPaise ?? 0n;
  if (!OPEN.includes(loan.status)) throw new GirviError(`This loan is already ${loan.status.toLowerCase()}`);
  if (principalPaise < 0n || interestPaise < 0n) throw new GirviError('Amounts cannot be negative');
  // Paid ahead in full: closing it takes no further money
  const paidAlready = loan.principalPaise === 0n && input.interestDuePaise === 0n;
  if (principalPaise + interestPaise <= 0n && !paidAlready) throw new GirviError('Payment amount must be greater than zero');
  if (principalPaise > loan.principalPaise) throw new GirviError(`Only ${rs(loan.principalPaise)} of principal is open`);

  const left = loan.principalPaise - principalPaise;
  const holds = left === 0n ? await findActiveVendorHolds(loan.id, undefined, tx) : [];
  if (holds.length && !input.whileWithVendor) {
    throw new GirviError(
      `The ornaments are with a vendor (${holds.map((h) => h.repledgeLoanNo).join(', ')}). The full principal can be taken once the packet is back.`,
      409,
    );
  }
  const closes = left === 0n && !holds.length && interestPaise + discount >= input.interestDuePaise;

  const receiptNo = await dayNumber(tx, 'GR', 'girvi_receipt', date);
  const note = `${receiptNo}${input.note?.trim() ? ` · ${input.note.trim()}` : ''}`.slice(0, 255);
  const pay = (flowKind: FlowKind, amountPaise: bigint) =>
    tx.payment.create({
      data: { businessDate: date, refType: PayRefType.GIRVI, refId: loan.loanNo, direction: Direction.IN, flowKind, mode, amountPaise, note, createdById: userId, purpose: input.setOffAccount ? `SETOFF_${input.setOffAccount}` : null },
    });
  const principalRow = principalPaise > 0n ? await pay(FlowKind.GIRVI_PRINCIPAL_IN, principalPaise) : null;
  const interestRow = interestPaise > 0n ? await pay(FlowKind.GIRVI_INTEREST_IN, interestPaise) : null;
  const firstId = (principalRow ?? interestRow)?.id;

  // What each advance gave up is recorded, so a reversal can put it back exactly
  let remaining = principalPaise;
  let interestToNote = interestPaise;
  const tranches = await tx.girviTranche.findMany({ where: { girviId: loan.id, status: 'OPEN' }, orderBy: { seqNo: 'asc' } });
  for (const tranche of tranches) {
    const take = closes ? tranche.principalOpenPaise : remaining < tranche.principalOpenPaise ? remaining : tranche.principalOpenPaise;
    if (take <= 0n && !closes) continue;
    const open = tranche.principalOpenPaise - take;
    await tx.girviTranche.update({
      where: { id: tranche.id },
      data: { principalOpenPaise: open, status: open === 0n ? 'CLOSED' : 'OPEN', closedAt: open === 0n ? date : null },
    });
    if (firstId) {
      await tx.paymentAllocation.create({
        data: { paymentId: firstId, girviId: loan.id, trancheId: tranche.id, principalPaise: take, interestPaise: interestToNote },
      });
    }
    interestToNote = 0n;
    remaining -= take > remaining ? remaining : take;
  }

  if (interestPaise > 0n || discount > 0n) {
    await tx.girviInterestLedger.create({
      data: {
        girviId: loan.id,
        periodStart: loan.date,
        periodEnd: date,
        openingPrincipalPaise: loan.principalPaise,
        interestMode: loan.interestMode,
        ratePerMonthPct: loan.interestRatePerMonthPct,
        accruedInterestPaise: input.interestDuePaise,
        paidInterestPaise: interestPaise,
        waivedInterestPaise: discount,
        waivedByUserId: discount > 0n ? userId : undefined,
        waivedReason: discount > 0n ? 'Discount at redemption' : undefined,
        closingPrincipalPaise: left,
        paymentId: firstId,
      },
    });
  }

  const updated = await tx.girviLoan.update({
    where: { id: loan.id },
    data: {
      principalPaise: left,
      status: closes ? GirviStatus.REDEEMED : GirviStatus.PARTIAL,
      handoverState: closes ? 'PAID_AWAITING_RELEASE' : loan.handoverState,
      settledAt: closes ? date : undefined,
    },
  });

  if (principalPaise + interestPaise > 0n) await GlPostingService.postJournalEntry(tx, {
    journalDate: date,
    refType: closes ? 'GIRVI_REDEEM' : 'GIRVI_PAYMENT',
    refId: loan.loanNo,
    narration: `Girvi receipt ${receiptNo} on ${loan.loanNo}`,
    createdById: userId,
    lines: [
      { accountCode: input.setOffAccount ?? glAccountForPayMode(mode), debitPaise: principalPaise + interestPaise, creditPaise: 0n },
      ...(principalPaise > 0n ? [{ accountCode: '1006', debitPaise: 0n, creditPaise: principalPaise }] : []),
      ...(interestPaise > 0n ? [{ accountCode: '3003', debitPaise: 0n, creditPaise: interestPaise }] : []),
    ],
  });

  await writeLog({
    tx,
    userId,
    module: 'GIRVI',
    entityType: 'GIRVI_LOAN',
    entityId: loan.id,
    action: closes ? 'GIRVI_REDEEMED' : 'GIRVI_PART_PAYMENT',
    after: {
      loanNo: loan.loanNo,
      receiptNo,
      principal: Number(principalPaise) / 100,
      interest: Number(interestPaise) / 100,
      discount: Number(discount) / 100,
      remainingPrincipal: Number(left) / 100,
    },
  });

  return { receiptNo, loan: updated, closes, items: null as null };
}

/** Takes back one receipt: the money, the principal and the books, leaving both lines on record. */
export async function reverseGirviReceipt(tx: Tx, input: { loanId: string; receiptNo: string; reason: string; userId: string; refundMode?: PayMode }) {
  if (!input.reason.trim()) throw new GirviError('Say why this receipt is being reversed');
  const loan = await tx.girviLoan.findUnique({ where: { id: input.loanId }, include: { items: true } });
  if (!loan) throw new GirviError('Girvi loan not found', 404);
  if (loan.handoverState === 'SETTLED') throw new GirviError('The ornaments have been handed back, so this receipt cannot be reversed');
  if (loan.status === GirviStatus.FORFEITED) throw new GirviError('This loan was auctioned');

  const rows = await tx.payment.findMany({
    where: { refType: PayRefType.GIRVI, refId: loan.loanNo, direction: Direction.IN, reversedOfId: null, note: { startsWith: input.receiptNo } },
  });
  if (!rows.length) throw new GirviError('Receipt not found', 404);
  if (await tx.payment.findFirst({ where: { reversedOfId: { in: rows.map((r) => r.id) } } })) {
    throw new GirviError('This receipt was already reversed');
  }

  const today = new Date(todayInIndia());
  for (const row of rows) {
    await tx.payment.create({
      data: {
        businessDate: today,
        refType: row.refType,
        refId: row.refId,
        direction: Direction.OUT,
        flowKind: row.flowKind,
        mode: row.mode === PayMode.CREDIT ? row.mode : (input.refundMode ?? row.mode),
        purpose: row.purpose,
        amountPaise: row.amountPaise,
        fundAccountId: row.fundAccountId,
        reversedOfId: row.id,
        note: `${input.receiptNo} reversed: ${input.reason.trim()}`.slice(0, 255),
        createdById: input.userId,
      },
    });
  }

  const principal = rows.filter((r) => r.flowKind === FlowKind.GIRVI_PRINCIPAL_IN).reduce((n, r) => n + r.amountPaise, 0n);
  const interest = rows.filter((r) => r.flowKind === FlowKind.GIRVI_INTEREST_IN).reduce((n, r) => n + r.amountPaise, 0n);
  const allocations = await tx.paymentAllocation.findMany({ where: { paymentId: { in: rows.map((r) => r.id) } } });
  for (const a of allocations) {
    if (!a.trancheId || a.principalPaise <= 0n) continue;
    await tx.girviTranche.update({
      where: { id: a.trancheId },
      data: { principalOpenPaise: { increment: a.principalPaise }, status: 'OPEN', closedAt: null },
    });
  }

  const wasClosed = loan.status === GirviStatus.REDEEMED;
  const otherPrincipal = await tx.payment.count({
    where: {
      refType: PayRefType.GIRVI,
      refId: loan.loanNo,
      flowKind: FlowKind.GIRVI_PRINCIPAL_IN,
      reversedOfId: null,
      id: { notIn: rows.map((r) => r.id) },
      direction: Direction.IN,
    },
  });
  await tx.girviLoan.update({
    where: { id: loan.id },
    data: {
      principalPaise: loan.principalPaise + principal,
      status: otherPrincipal > 0 ? GirviStatus.PARTIAL : GirviStatus.ACTIVE,
      handoverState: 'ACTIVE',
      settledAt: null,
    },
  });

  // The ornaments were marked as given back in the metal register; they are held again
  if (wasClosed) {
    await PostingRules.postGirviOpen(tx as any, {
      loanId: loan.id,
      businessDate: today,
      disbursedPaise: 0n,
      byUserId: input.userId,
      items: loan.items
        .filter((i) => !i.isReleased)
        .map((i) => {
          const metal = i.metal === 'SILVER' ? ('SILVER' as const) : ('GOLD' as const);
          const purityPpt = parsePurityToPctAndPpt(i.purity, metal).purityPpt;
          return { metal, purityPpt, grossWeightMg: i.grossWeightMg, fineWeightMg: Math.round((i.netWeightMg * purityPpt) / 1000) };
        }),
    });
  }

  await GlPostingService.postJournalEntry(tx, {
    journalDate: today,
    refType: 'GIRVI_REVERSAL',
    refId: loan.loanNo,
    narration: `Receipt ${input.receiptNo} reversed: ${input.reason.trim()}`,
    createdById: input.userId,
    lines: [
      ...(principal > 0n ? [{ accountCode: '1006', debitPaise: principal, creditPaise: 0n }] : []),
      ...(interest > 0n ? [{ accountCode: '3003', debitPaise: interest, creditPaise: 0n }] : []),
      ...rows.map((r) => ({
        accountCode: r.purpose?.startsWith('SETOFF_') ? r.purpose.slice(7) : glAccountForPayMode(input.refundMode ?? r.mode),
        debitPaise: 0n,
        creditPaise: r.amountPaise,
      })),
    ],
  });

  await writeLog({
    tx,
    userId: input.userId,
    module: 'GIRVI',
    entityType: 'GIRVI_LOAN',
    entityId: loan.id,
    action: 'GIRVI_RECEIPT_REVERSED',
    severity: 'WARN',
    reasonText: input.reason.trim(),
    after: { loanNo: loan.loanNo, receiptNo: input.receiptNo, principal: Number(principal) / 100, interest: Number(interest) / 100 },
  });

  return { principalPaise: principal, interestPaise: interest };
}
