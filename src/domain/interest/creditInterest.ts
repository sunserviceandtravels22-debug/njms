/**
 * World-Class Sarafa Customer Khata / Promissory Credit Interest Engine
 * Implements traditional Indian jeweller promissory credit conventions:
 * 1. Vaada Tareekh (Promise Date) & Grace Period (typically 7 days)
 * 2. Overdue Policies:
 *    - INTEREST_FREE_IF_ON_TIME: 0% interest if cleared before promiseDate + grace; overdue days charged post-deadline.
 *    - RETROACTIVE_FROM_SALE_DATE: If customer defaults past grace, interest is calculated retroactively from sale date.
 *    - IMMEDIATE_MONTHLY_INTEREST: Monthly interest starts accruing from Day 1 on unpaid balance.
 * 3. 30-Day Sarafa Month convention
 * 4. Staggered Part-Payment Allocation (INTEREST_FIRST vs PRINCIPAL_FIRST)
 * 5. Full Jamabandi Schedule tracking
 */

export type CreditInterestPolicy =
  | 'INTEREST_FREE_IF_ON_TIME'
  | 'RETROACTIVE_FROM_SALE_DATE'
  | 'IMMEDIATE_MONTHLY_INTEREST';

export type CreditCompoundingMode = 'SIMPLE' | 'COMPOUND_MONTHLY';
export type AllocationOrder = 'INTEREST_FIRST' | 'PRINCIPAL_FIRST';

export interface CreditPaymentRecord {
  date: Date | string;
  amountPaise: bigint;
  principalPaidPaise?: bigint;
  interestPaidPaise?: bigint;
}

export interface CreditInterestInput {
  principalPaise: bigint;
  agreementDate: Date | string;
  promiseDate: Date | string;
  asOfDate: Date | string;
  gracePeriodDays?: number;
  chargeInterestIfOverdue?: boolean;
  interestPolicy?: CreditInterestPolicy;
  ratePerMonthPct?: number; // e.g. 1.5% per month (18% p.a.)
  compoundingMode?: CreditCompoundingMode;
  allocationOrder?: AllocationOrder;
  payments?: CreditPaymentRecord[];
}

export interface JamabandiScheduleRow {
  stepNo: number;
  date: string;
  eventDescription: string;
  openingPrincipalPaise: bigint;
  interestAccruedPaise: bigint;
  paymentPaise: bigint;
  interestPaidPaise: bigint;
  principalPaidPaise: bigint;
  closingPrincipalPaise: bigint;
}

export interface CreditInterestResult {
  principalPaise: bigint;
  isOverdue: boolean;
  daysSinceAgreement: number;
  daysOverdue: number;
  interestAccrualDays: number;
  effectiveMonths: number;
  ratePerMonthPct: number;
  
  // Outstanding Financials
  accruedInterestPaise: bigint;
  totalPaidPrincipalPaise: bigint;
  totalPaidInterestPaise: bigint;
  outstandingPrincipalPaise: bigint;
  totalOutstandingPayablePaise: bigint;
  
  // Audit & Ledger Schedule
  schedule: JamabandiScheduleRow[];
}

/**
 * Computes overdue credit duration, accrued interest, and staggered Jamabandi allocation.
 */
export function computeCreditInterest(input: CreditInterestInput): CreditInterestResult {
  const agrDate = new Date(input.agreementDate);
  const prmDate = new Date(input.promiseDate);
  const asOf = new Date(input.asOfDate);

  const startUtc = Date.UTC(agrDate.getFullYear(), agrDate.getMonth(), agrDate.getDate());
  const promiseUtc = Date.UTC(prmDate.getFullYear(), prmDate.getMonth(), prmDate.getDate());
  const asOfUtc = Date.UTC(asOf.getFullYear(), asOf.getMonth(), asOf.getDate());

  const daysSinceAgreement = Math.max(0, Math.floor((asOfUtc - startUtc) / (1000 * 60 * 60 * 24)));
  const graceDays = input.gracePeriodDays ?? 7;
  const graceDeadlineUtc = promiseUtc + graceDays * (1000 * 60 * 60 * 24);

  const isOverdue = asOfUtc > graceDeadlineUtc;
  const daysOverdue = isOverdue ? Math.max(0, Math.floor((asOfUtc - promiseUtc) / (1000 * 60 * 60 * 24))) : 0;

  const chargeInterest = input.chargeInterestIfOverdue ?? true;
  const policy: CreditInterestPolicy = input.interestPolicy || 'INTEREST_FREE_IF_ON_TIME';
  const ratePm = input.ratePerMonthPct ?? 1.5;
  const compounding: CreditCompoundingMode = input.compoundingMode || 'SIMPLE';
  const allocation: AllocationOrder = input.allocationOrder || 'INTEREST_FIRST';

  // Determine applicable interest accrual days
  let interestDays = 0;
  if (chargeInterest) {
    if (policy === 'IMMEDIATE_MONTHLY_INTEREST') {
      interestDays = daysSinceAgreement;
    } else if (isOverdue) {
      if (policy === 'RETROACTIVE_FROM_SALE_DATE') {
        interestDays = daysSinceAgreement;
      } else {
        // INTEREST_FREE_IF_ON_TIME: only days beyond promise date
        interestDays = daysOverdue;
      }
    }
  }

  const effectiveMonths = interestDays / 30; // 30-day standard Sarafa convention

  // Gross interest calculation on opening principal
  let rawInterest = 0;
  const principalNum = Number(input.principalPaise);

  if (compounding === 'SIMPLE') {
    rawInterest = principalNum * (ratePm / 100) * effectiveMonths;
  } else {
    rawInterest = principalNum * (Math.pow(1 + ratePm / 100, effectiveMonths) - 1);
  }

  const grossAccruedInterestPaise = BigInt(Math.max(0, Math.round(rawInterest)));

  // Staggered payment allocation (Jamabandi ledger)
  let currentPrincipal = input.principalPaise;
  let remainingAccruedInterest = grossAccruedInterestPaise;
  let totalPaidPrincipal = 0n;
  let totalPaidInterest = 0n;

  const schedule: JamabandiScheduleRow[] = [
    {
      stepNo: 1,
      date: agrDate.toISOString().slice(0, 10),
      eventDescription: 'Sale Agreement / Promissory Note Scaffolding',
      openingPrincipalPaise: input.principalPaise,
      interestAccruedPaise: 0n,
      paymentPaise: 0n,
      interestPaidPaise: 0n,
      principalPaidPaise: 0n,
      closingPrincipalPaise: input.principalPaise,
    },
  ];

  if (input.payments && input.payments.length > 0) {
    // Sort payments chronologically
    const sortedPayments = [...input.payments].sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
    );

    sortedPayments.forEach((p, idx) => {
      const pAmt = BigInt(p.amountPaise);
      let pInterest = 0n;
      let pPrincipal = 0n;

      if (allocation === 'INTEREST_FIRST') {
        if (pAmt <= remainingAccruedInterest) {
          pInterest = pAmt;
          remainingAccruedInterest -= pAmt;
        } else {
          pInterest = remainingAccruedInterest;
          pPrincipal = pAmt - remainingAccruedInterest;
          remainingAccruedInterest = 0n;
          currentPrincipal = currentPrincipal > pPrincipal ? currentPrincipal - pPrincipal : 0n;
        }
      } else {
        // PRINCIPAL_FIRST
        if (pAmt <= currentPrincipal) {
          pPrincipal = pAmt;
          currentPrincipal -= pAmt;
        } else {
          pPrincipal = currentPrincipal;
          pInterest = pAmt - currentPrincipal;
          currentPrincipal = 0n;
          remainingAccruedInterest =
            remainingAccruedInterest > pInterest ? remainingAccruedInterest - pInterest : 0n;
        }
      }

      totalPaidPrincipal += pPrincipal;
      totalPaidInterest += pInterest;

      schedule.push({
        stepNo: idx + 2,
        date: new Date(p.date).toISOString().slice(0, 10),
        eventDescription: `Part-Payment (${allocation === 'INTEREST_FIRST' ? 'Interest First' : 'Principal First'})`,
        openingPrincipalPaise: currentPrincipal + pPrincipal,
        interestAccruedPaise: 0n,
        paymentPaise: pAmt,
        interestPaidPaise: pInterest,
        principalPaidPaise: pPrincipal,
        closingPrincipalPaise: currentPrincipal,
      });
    });
  }

  const outstandingPrincipalPaise = currentPrincipal;
  const totalOutstandingPayablePaise = outstandingPrincipalPaise + remainingAccruedInterest;

  return {
    principalPaise: input.principalPaise,
    isOverdue,
    daysSinceAgreement,
    daysOverdue,
    interestAccrualDays: interestDays,
    effectiveMonths,
    ratePerMonthPct: ratePm,
    accruedInterestPaise: remainingAccruedInterest,
    totalPaidPrincipalPaise: totalPaidPrincipal,
    totalPaidInterestPaise: totalPaidInterest,
    outstandingPrincipalPaise,
    totalOutstandingPayablePaise,
    schedule,
  };
}
