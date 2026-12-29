// Implements: FR-CRD-04 | Doc: docs/plans/2026-12-29-part2-customer-list-and-360.md §3
// What one udhari account owes on a given day, principal and interest. Every screen
// that shows an amount due uses this, so they cannot disagree.
import type { CreditPayment, CustomerCredit } from '@prisma/client';
import { computeCreditInterest } from '@/domain/interest/creditInterest';

export type CreditWithPayments = CustomerCredit & { payments: CreditPayment[] };

export function udhariInterest(c: CreditWithPayments, asOfDate: Date | string, interestRule = c.interestRule) {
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
    payments: [...c.payments]
      .sort((a, b) => a.paymentDate.getTime() - b.paymentDate.getTime())
      .map((p) => ({
        date: p.paymentDate,
        amountPaise: p.amountPaise,
        principalPaidPaise: p.principalPaise,
        interestPaidPaise: p.interestPaise,
        waivedInterestPaise: p.waivedInterestPaise,
        paymentType: p.paymentType,
      })),
  });
}

export function udhariDue(c: CreditWithPayments, asOfDate: Date | string) {
  const interestPaise = udhariInterest(c, asOfDate).accruedInterestPaise;
  return {
    principalPaise: c.outstandingPrincipalPaise,
    interestPaise,
    totalPaise: c.outstandingPrincipalPaise + interestPaise,
  };
}
