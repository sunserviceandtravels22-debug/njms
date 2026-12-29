import { accrueMonths, type Accrual } from './accrue';
/**
 * Sarafa Customer Khata 360° Running-Balance Period Interest Engine
 *
 * Implements period-by-period running-balance interest calculation:
 * 1. Supports Interest ON / OFF (defaults to OFF = 0% on new sales unless enabled/customized).
 * 2. Flexible Start Trigger ("From When"):
 *    - AFTER_PROMISE_DATE (0% until promiseDate + grace; accrues from promiseDate if overdue)
 *    - FROM_SALE_DATE (Day 1 from sale / agreementDate)
 *    - RETROACTIVE_FROM_SALE_DATE (0% if paid before promiseDate + grace; backdated to saleDate if overdue)
 *    - CUSTOM_START_DATE (any owner-specified calendar date)
 * 3. Compounding modes: SIMPLE, COMPOUND_HALF_YEARLY (6-Mo), COMPOUND_YEARLY, COMPOUND_MONTHLY.
 * 4. Period-by-period running principal: Partial principal payments immediately reduce the principal
 *    base for all subsequent days; interest-only payments reduce the accrued interest pool while keeping
 *    principal intact; agreed settlement amounts can differ from suggested math via waiver/override.
 * 5. Emits readable formula breakdown for every period & payment so the user sees exact math.
 */

export type CreditInterestPolicy =
  | 'INTEREST_FREE_IF_ON_TIME'
  | 'RETROACTIVE_FROM_SALE_DATE'
  | 'IMMEDIATE_MONTHLY_INTEREST';

export type CreditInterestStartTrigger =
  | 'AFTER_PROMISE_DATE'
  | 'FROM_SALE_DATE'
  | 'RETROACTIVE_FROM_SALE_DATE'
  | 'CUSTOM_START_DATE';

export type CreditCompoundingMode =
  | 'SIMPLE'
  | 'COMPOUND_HALF_YEARLY'
  | 'COMPOUND_YEARLY'
  | 'COMPOUND_MONTHLY';

export type AllocationOrder =
  | 'INTEREST_FIRST'
  | 'PRINCIPAL_FIRST'
  | 'INTEREST_ONLY'
  | 'PRINCIPAL_ONLY'
  | 'CUSTOM_SPLIT';

export interface CreditPaymentRecord {
  date: Date | string;
  amountPaise: bigint;
  principalPaidPaise?: bigint;
  interestPaidPaise?: bigint;
  waivedInterestPaise?: bigint;
  paymentType?: AllocationOrder | string;
  settlementNote?: string | null;
}

export interface CreditInterestInput {
  principalPaise: bigint;
  agreementDate: Date | string;
  promiseDate: Date | string;
  asOfDate: Date | string;
  gracePeriodDays?: number;
  chargeInterestIfOverdue?: boolean;
  interestPolicy?: CreditInterestPolicy;
  interestStartTrigger?: CreditInterestStartTrigger;
  customInterestStartDate?: Date | string | null;
  ratePerMonthPct?: number;
  compoundingMode?: CreditCompoundingMode;
  allocationOrder?: AllocationOrder;
  payments?: CreditPaymentRecord[];
  /**
   * CONTINUOUS: compounding runs from the day interest started, whatever is paid.
   * RESTART: the earlier rule, where each payment began a new period. Kept for accounts
   * opened under it until the owner switches them.
   */
  interestRule?: 'CONTINUOUS' | 'RESTART' | string;
}

export interface JamabandiScheduleRow {
  stepNo: number;
  rowType: 'OPENING' | 'INTEREST_ACCRUAL' | 'PAYMENT';
  fromDate?: string;
  date: string;
  daysCharged?: number;
  eventDescription: string;
  formulaText: string;
  openingPrincipalPaise: bigint;
  interestAccruedPaise: bigint;
  paymentPaise: bigint;
  interestPaidPaise: bigint;
  waivedInterestPaise: bigint;
  principalPaidPaise: bigint;
  closingPrincipalPaise: bigint;
  closingInterestPoolPaise: bigint;
}

export interface CreditInterestResult {
  principalPaise: bigint;
  interestEnabled: boolean;
  isOverdue: boolean;
  daysSinceAgreement: number;
  daysOverdue: number;
  interestAccrualDays: number;
  effectiveStartDate: string | null;
  effectiveMonths: number;
  ratePerMonthPct: number;
  compoundingMode: CreditCompoundingMode;

  // Totals & Balances
  suggestedTotalInterestPaise: bigint;
  accruedInterestPaise: bigint; // Unpaid remaining interest pool
  totalPaidPrincipalPaise: bigint;
  totalPaidInterestPaise: bigint;
  totalWaivedInterestPaise: bigint;
  outstandingPrincipalPaise: bigint;
  totalOutstandingPayablePaise: bigint;

  // Transparent Step-by-Step Schedule
  schedule: JamabandiScheduleRow[];
  periodBreakdown: JamabandiScheduleRow[];
}

function toUtcMidnightMs(d: Date | string): number {
  const dt = new Date(d);
  return Date.UTC(dt.getFullYear(), dt.getMonth(), dt.getDate());
}

function toIsoDate(utcMs: number): string {
  return new Date(utcMs).toISOString().slice(0, 10);
}

function computeIntervalInterestPaise(
  principalNum: number,
  ratePmPct: number,
  daysCharged: number,
  compoundingMode: CreditCompoundingMode
): bigint {
  if (principalNum <= 0 || ratePmPct <= 0 || daysCharged <= 0) return 0n;
  const r = ratePmPct / 100;
  const months = daysCharged / 30;

  if (compoundingMode === 'COMPOUND_MONTHLY') {
    const amt = principalNum * (Math.pow(1 + r, months) - 1);
    return BigInt(Math.max(0, Math.round(amt)));
  }
  if (compoundingMode === 'COMPOUND_HALF_YEARLY') {
    const fullSlabs = Math.floor(months / 6);
    const tail = months - fullSlabs * 6;
    let p = principalNum;
    for (let i = 0; i < fullSlabs; i++) p += p * r * 6;
    p += p * r * tail;
    return BigInt(Math.max(0, Math.round(p - principalNum)));
  }
  if (compoundingMode === 'COMPOUND_YEARLY') {
    const fullYears = Math.floor(months / 12);
    const tail = months - fullYears * 12;
    let p = principalNum;
    for (let i = 0; i < fullYears; i++) p += p * r * 12;
    p += p * r * tail;
    return BigInt(Math.max(0, Math.round(p - principalNum)));
  }
  // SIMPLE
  return BigInt(Math.max(0, Math.round(principalNum * r * months)));
}

/**
 * Resolves effective start UTC date from policy / start trigger.
 */
function resolveInterestStartUtc(params: {
  startUtc: number;
  promiseUtc: number;
  asOfUtc: number;
  graceDays: number;
  chargeInterest: boolean;
  policy: CreditInterestPolicy;
  trigger?: CreditInterestStartTrigger;
  customStartDate?: Date | string | null;
}): { effectiveStartUtc: number | null; isOverdue: boolean; daysOverdue: number } {
  const { startUtc, promiseUtc, asOfUtc, graceDays, chargeInterest, policy, trigger, customStartDate } =
    params;

  const graceDeadlineUtc = promiseUtc + graceDays * 86400000;
  const isOverdue = asOfUtc > graceDeadlineUtc;
  const daysOverdue = isOverdue ? Math.max(0, Math.floor((asOfUtc - promiseUtc) / 86400000)) : 0;

  if (!chargeInterest) {
    return { effectiveStartUtc: null, isOverdue, daysOverdue };
  }

  const resolvedTrigger: CreditInterestStartTrigger =
    trigger ||
    (policy === 'IMMEDIATE_MONTHLY_INTEREST'
      ? 'FROM_SALE_DATE'
      : policy === 'RETROACTIVE_FROM_SALE_DATE'
      ? 'RETROACTIVE_FROM_SALE_DATE'
      : 'AFTER_PROMISE_DATE');

  if (resolvedTrigger === 'FROM_SALE_DATE') {
    return { effectiveStartUtc: startUtc, isOverdue, daysOverdue };
  }
  if (resolvedTrigger === 'CUSTOM_START_DATE' && customStartDate) {
    const customUtc = toUtcMidnightMs(customStartDate);
    return {
      effectiveStartUtc: asOfUtc >= customUtc ? customUtc : null,
      isOverdue,
      daysOverdue,
    };
  }
  if (resolvedTrigger === 'RETROACTIVE_FROM_SALE_DATE') {
    return {
      effectiveStartUtc: isOverdue ? startUtc : null,
      isOverdue,
      daysOverdue,
    };
  }
  // AFTER_PROMISE_DATE
  return {
    effectiveStartUtc: isOverdue ? promiseUtc : null,
    isOverdue,
    daysOverdue,
  };
}

/**
 * Computes running-balance Khata period interest & payment allocations with full breakdown.
 */
export function computeCreditInterest(input: CreditInterestInput): CreditInterestResult {
  const startUtc = toUtcMidnightMs(input.agreementDate);
  const promiseUtc = toUtcMidnightMs(input.promiseDate);
  const asOfUtc = toUtcMidnightMs(input.asOfDate);

  const daysSinceAgreement = Math.max(0, Math.floor((asOfUtc - startUtc) / 86400000));
  const graceDays = input.gracePeriodDays ?? 7;

  const ratePm = Math.max(0, Number(input.ratePerMonthPct ?? 0));
  const chargeInterest =
    input.chargeInterestIfOverdue !== undefined
      ? Boolean(input.chargeInterestIfOverdue)
      : ratePm > 0;
  const policy: CreditInterestPolicy = input.interestPolicy || 'INTEREST_FREE_IF_ON_TIME';
  const compounding: CreditCompoundingMode = input.compoundingMode || 'SIMPLE';
  const defaultAllocation: AllocationOrder = input.allocationOrder || 'INTEREST_FIRST';

  const { effectiveStartUtc, isOverdue, daysOverdue } = resolveInterestStartUtc({
    startUtc,
    promiseUtc,
    asOfUtc,
    graceDays,
    chargeInterest: chargeInterest && ratePm > 0,
    policy,
    trigger: input.interestStartTrigger,
    customStartDate: input.customInterestStartDate,
  });

  let currentPrincipal = input.principalPaise;
  let interestPool = 0n;
  let suggestedTotalInterestPaise = 0n;
  let totalPaidPrincipal = 0n;
  let totalPaidInterest = 0n;
  let totalWaivedInterest = 0n;
  let totalAccrualDays = 0;

  const schedule: JamabandiScheduleRow[] = [
    {
      stepNo: 1,
      rowType: 'OPENING',
      date: toIsoDate(startUtc),
      eventDescription: 'Sale / Credit Opening Balance',
      formulaText:
        chargeInterest && ratePm > 0
          ? `Principal ₹${(Number(input.principalPaise) / 100).toLocaleString('en-IN')} @ ${ratePm}%/mo (${compounding})`
          : `Principal ₹${(Number(input.principalPaise) / 100).toLocaleString('en-IN')} · Interest OFF (0%)`,
      openingPrincipalPaise: input.principalPaise,
      interestAccruedPaise: 0n,
      paymentPaise: 0n,
      interestPaidPaise: 0n,
      waivedInterestPaise: 0n,
      principalPaidPaise: 0n,
      closingPrincipalPaise: input.principalPaise,
      closingInterestPoolPaise: 0n,
    },
  ];
  const periodBreakdown: JamabandiScheduleRow[] = [...schedule];

  const sortedPayments = [...(input.payments || [])]
    .map((p) => ({ ...p, utcMs: toUtcMidnightMs(p.date) }))
    .filter((p) => p.utcMs <= asOfUtc)
    .sort((a, b) => a.utcMs - b.utcMs);

  let cursorUtc = effectiveStartUtc ?? startUtc;
  const continuous = input.interestRule !== 'RESTART';
  const running: Accrual = { principal: 0, unpaid: 0, capitalised: 0, months: 0 };
  let stepCounter = 2;

  const accrueUpTo = (targetUtc: number, labelPrefix: string): bigint => {
    if (effectiveStartUtc === null || currentPrincipal <= 0n || ratePm <= 0) {
      cursorUtc = Math.max(cursorUtc, targetUtc);
      return 0n;
    }
    const segStart = Math.max(cursorUtc, effectiveStartUtc);
    let accrued = 0n;
    if (targetUtc > segStart) {
      const segDays = Math.floor((targetUtc - segStart) / 86400000);
      if (segDays > 0) {
        if (continuous) {
          running.principal = Number(currentPrincipal);
          running.unpaid = Number(interestPool);
          running.capitalised = Math.min(running.capitalised, running.unpaid);
          accrueMonths(running, (targetUtc - effectiveStartUtc) / 86400000 / 30, ratePm, compounding);
          accrued = BigInt(Math.max(0, Math.round(running.unpaid - Number(interestPool))));
        } else {
          accrued = computeIntervalInterestPaise(Number(currentPrincipal), ratePm, segDays, compounding);
        }
        if (accrued > 0n) {
          interestPool += accrued;
          suggestedTotalInterestPaise += accrued;
          totalAccrualDays += segDays;
          const pRupees = Math.round(Number(currentPrincipal) / 100);
          const intRupees = Math.round((Number(accrued) / 100) * 100) / 100;
          periodBreakdown.push({
            stepNo: periodBreakdown.length + 1,
            rowType: 'INTEREST_ACCRUAL',
            fromDate: toIsoDate(segStart),
            date: toIsoDate(targetUtc),
            daysCharged: segDays,
            eventDescription: `${labelPrefix} (${segDays} days)`,
            formulaText: `${toIsoDate(segStart)} → ${toIsoDate(targetUtc)} (${segDays}d): ₹${pRupees.toLocaleString('en-IN')} × ${ratePm}%/mo × (${segDays}/30) = +₹${intRupees.toLocaleString('en-IN')}`,
            openingPrincipalPaise: currentPrincipal,
            interestAccruedPaise: accrued,
            paymentPaise: 0n,
            interestPaidPaise: 0n,
            waivedInterestPaise: 0n,
            principalPaidPaise: 0n,
            closingPrincipalPaise: currentPrincipal,
            closingInterestPoolPaise: interestPool,
          });
        }
      }
    }
    cursorUtc = Math.max(cursorUtc, targetUtc);
    return accrued;
  };

  for (const p of sortedPayments) {
    // 1. Accrue interest on CURRENT principal up to this payment's date
    const periodInterestAccrued = accrueUpTo(p.utcMs, 'Interest Accrued Before Payment');

    const pAmt = BigInt(p.amountPaise);
    const hasExplicitSplit =
      p.principalPaidPaise !== undefined &&
      p.interestPaidPaise !== undefined;

    let pInterest = 0n;
    let pPrincipal = 0n;
    let pWaived = p.waivedInterestPaise ? BigInt(p.waivedInterestPaise) : 0n;

    if (hasExplicitSplit) {
      pInterest = BigInt(p.interestPaidPaise!);
      pPrincipal = BigInt(p.principalPaidPaise!);
      // Deduct settled interest + waived interest from remaining pool
      const intCleared = pInterest + pWaived;
      interestPool = interestPool > intCleared ? interestPool - intCleared : 0n;
      currentPrincipal = currentPrincipal > pPrincipal ? currentPrincipal - pPrincipal : 0n;
    } else {
      const mode = (p.paymentType as AllocationOrder) || defaultAllocation;
      if (mode === 'INTEREST_ONLY') {
        pInterest = pAmt <= interestPool ? pAmt : interestPool;
        pPrincipal = pAmt > interestPool ? pAmt - interestPool : 0n;
        interestPool = interestPool > pInterest ? interestPool - pInterest : 0n;
        currentPrincipal = currentPrincipal > pPrincipal ? currentPrincipal - pPrincipal : 0n;
      } else if (mode === 'PRINCIPAL_ONLY' || mode === 'PRINCIPAL_FIRST') {
        pPrincipal = pAmt <= currentPrincipal ? pAmt : currentPrincipal;
        pInterest = pAmt > currentPrincipal ? pAmt - currentPrincipal : 0n;
        currentPrincipal -= pPrincipal;
        interestPool = interestPool > pInterest ? interestPool - pInterest : 0n;
      } else {
        // INTEREST_FIRST
        if (pAmt <= interestPool) {
          pInterest = pAmt;
          interestPool -= pAmt;
        } else {
          pInterest = interestPool;
          pPrincipal = pAmt - interestPool;
          interestPool = 0n;
          currentPrincipal = currentPrincipal > pPrincipal ? currentPrincipal - pPrincipal : 0n;
        }
      }
    }

    totalPaidPrincipal += pPrincipal;
    totalPaidInterest += pInterest;
    totalWaivedInterest += pWaived;

    const pPaidRs = Math.round(Number(pPrincipal) / 100);
    const iPaidRs = Math.round(Number(pInterest) / 100);
    const waivedRs = Math.round(Number(pWaived) / 100);
    const closePRs = Math.round(Number(currentPrincipal) / 100);

    const payRow: JamabandiScheduleRow = {
      stepNo: stepCounter++,
      rowType: 'PAYMENT',
      date: toIsoDate(p.utcMs),
      eventDescription: p.settlementNote
        ? `Payment (${p.settlementNote})`
        : pPrincipal > 0n && pInterest > 0n
        ? 'Part-Payment (Interest + Principal)'
        : pInterest > 0n
        ? 'Interest Payment'
        : 'Principal Part-Payment',
      formulaText: `Paid ₹${Math.round(Number(pAmt) / 100).toLocaleString('en-IN')} → Interest: ₹${iPaidRs.toLocaleString('en-IN')}${waivedRs > 0 ? ` (Waived ₹${waivedRs})` : ''} · Principal Reduced: ₹${pPaidRs.toLocaleString('en-IN')} → New Balance: ₹${closePRs.toLocaleString('en-IN')}`,
      openingPrincipalPaise: currentPrincipal + pPrincipal,
      interestAccruedPaise: periodInterestAccrued,
      paymentPaise: pAmt,
      interestPaidPaise: pInterest,
      waivedInterestPaise: pWaived,
      principalPaidPaise: pPrincipal,
      closingPrincipalPaise: currentPrincipal,
      closingInterestPoolPaise: interestPool,
    };
    schedule.push(payRow);
    periodBreakdown.push({ ...payRow, stepNo: periodBreakdown.length + 1 });
  }

  // Final period from last payment (or start) to asOfDate on remaining reduced principal
  accrueUpTo(asOfUtc, 'Current Period Interest');

  const outstandingPrincipalPaise = currentPrincipal;
  const totalOutstandingPayablePaise = outstandingPrincipalPaise + interestPool;

  return {
    principalPaise: input.principalPaise,
    interestEnabled: chargeInterest && ratePm > 0,
    isOverdue,
    daysSinceAgreement,
    daysOverdue,
    interestAccrualDays: totalAccrualDays,
    effectiveStartDate: effectiveStartUtc ? toIsoDate(effectiveStartUtc) : null,
    effectiveMonths: Math.round((totalAccrualDays / 30) * 100) / 100,
    ratePerMonthPct: ratePm,
    compoundingMode: compounding,
    suggestedTotalInterestPaise,
    accruedInterestPaise: interestPool,
    totalPaidPrincipalPaise: totalPaidPrincipal,
    totalPaidInterestPaise: totalPaidInterest,
    totalWaivedInterestPaise: totalWaivedInterest,
    outstandingPrincipalPaise,
    totalOutstandingPayablePaise,
    schedule,
    periodBreakdown,
  };
}
