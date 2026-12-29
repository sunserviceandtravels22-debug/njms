// Implements: FR-CRD-04 | Doc: docs/plans/2026-12-29-part2-customer-list-and-360.md §3
// What one udhari account owes on a given day, principal and interest. Every screen
// that shows an amount due uses this, so they cannot disagree.
import type { CreditPayment, CustomerCredit } from '@prisma/client';
import { computeCreditInterest, type CreditTerms, type EarlierTerms } from '@/domain/interest/creditInterest';

export type CreditWithPayments = CustomerCredit & { payments: CreditPayment[] };

/** Entries that still count. A reversed receipt stays on record but no longer does. */
export const livePayments = <T extends { reversedAt?: Date | null }>(payments: T[]) => payments.filter((p) => !p.reversedAt);

export function earlierTerms(c: { termsHistory?: string | null }): EarlierTerms[] {
  if (!c.termsHistory) return [];
  try {
    const list = JSON.parse(c.termsHistory);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/**
 * `whatIf` replaces the saved terms for the calculator, and then the history of changes
 * is left out: it answers "what would this cost on these terms from the start".
 */
export function udhariInterest(
  c: CreditWithPayments,
  asOfDate: Date | string,
  interestRule: string = c.interestRule,
  whatIf?: Partial<CreditTerms>,
) {
  const live = livePayments(c.payments).sort((a, b) => a.paymentDate.getTime() - b.paymentDate.getTime() || a.createdAt.getTime() - b.createdAt.getTime());
  return computeCreditInterest({
    principalPaise: c.principalPaise,
    interestRule,
    agreementDate: c.agreementDate,
    promiseDate: c.promiseDate,
    asOfDate,
    gracePeriodDays: c.gracePeriodDays,
    chargeInterestIfOverdue: c.chargeInterestIfOverdue,
    interestPolicy: c.interestPolicy as any,
    interestStartTrigger: c.interestStartTrigger as any,
    customInterestStartDate: c.customInterestStartDate,
    ratePerMonthPct: Number(c.ratePerMonthPct),
    compoundingMode: c.compoundingMode as any,
    allocationOrder: c.allocationOrder as any,
    ...whatIf,
    earlierTerms: whatIf ? [] : earlierTerms(c),
    writtenOff: c.status === 'WRITTEN_OFF' ? { date: c.writtenOffAt ?? writtenOffNoteDate(c.notes) ?? asOfDate } : null,
    closedUnpaid: c.status === 'CLOSED' && c.paidPrincipalPaise < c.principalPaise && c.outstandingPrincipalPaise === 0n && live.length === 0,
    payments: live.map((p) => ({
      date: p.paymentDate,
      amountPaise: p.amountPaise,
      principalPaidPaise: p.principalPaise,
      interestPaidPaise: p.interestPaise,
      waivedInterestPaise: p.waivedInterestPaise,
      advancePaise: p.advancePaise,
      paymentType: p.paymentType,
      settlementNote: p.settlementNote,
      note: p.chequeStatus === 'PENDING' ? 'cheque not cleared yet' : undefined,
    })),
  });
}

/** Accounts written off before the date had its own column carry it in the notes. */
const writtenOffNoteDate = (notes: string | null) => notes?.match(/\[WRITTEN_OFF (\d{4}-\d{2}-\d{2})/)?.[1];

export function udhariDue(c: CreditWithPayments, asOfDate: Date | string) {
  const interestPaise = udhariInterest(c, asOfDate).accruedInterestPaise;
  return {
    principalPaise: c.outstandingPrincipalPaise,
    interestPaise,
    totalPaise: c.outstandingPrincipalPaise + interestPaise,
  };
}
