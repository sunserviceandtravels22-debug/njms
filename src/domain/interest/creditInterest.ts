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
  advancePaise?: bigint; // received above what was owed, held for the customer
  paymentType?: AllocationOrder | string;
  settlementNote?: string | null;
  note?: string; // shown beside the line, e.g. "cheque pending"
}

/** The terms that decide when interest starts and what it costs. */
export interface CreditTerms {
  chargeInterestIfOverdue?: boolean;
  interestPolicy?: CreditInterestPolicy;
  interestStartTrigger?: CreditInterestStartTrigger;
  customInterestStartDate?: Date | string | null;
  ratePerMonthPct?: number;
  compoundingMode?: CreditCompoundingMode;
  promiseDate: Date | string;
  gracePeriodDays?: number;
}

/** Terms that applied before the day `until`. */
export type EarlierTerms = CreditTerms & { until: string };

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
  /** Oldest first. The fields above are the terms from the last change onwards. */
  earlierTerms?: EarlierTerms[];
  writtenOff?: { date: Date | string } | null;
  /** Closed with nothing paid, because the bill was cancelled: nothing is owed. */
  closedUnpaid?: boolean;
}

export interface JamabandiScheduleRow {
  stepNo: number;
  rowType: 'OPENING' | 'INTEREST_ACCRUAL' | 'PAYMENT' | 'TERMS' | 'WRITE_OFF' | 'ADJUSTMENT';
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
  writtenOffPaise: bigint; // principal given up
  interestForgonePaise: bigint; // interest given up with it
  recoveredPaise: bigint; // came back after the write-off
  advanceHeldPaise: bigint;
  interestNote: string; // why interest is or is not running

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

interface Step {
  base: number;
  months: number;
  amount: number;
}

const rupees = (paise: number | bigint) =>
  (Number(paise) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** The arithmetic behind one interest line, written so it can be checked by hand. */
function stepsText(steps: Step[], principal: number, ratePmPct: number, mode: CreditCompoundingMode) {
  return steps
    .map((s) => {
      const days = Math.round(s.months * 30 * 100) / 100;
      const extra = Math.round(s.base - principal);
      const base = extra > 0 ? `(₹${rupees(principal)} + ₹${rupees(extra)} interest added)` : `₹${rupees(s.base)}`;
      const time =
        mode === 'COMPOUND_MONTHLY'
          ? `((1 + ${ratePmPct}%)^(${days} days ÷ 30) − 1)`
          : `${ratePmPct}% × ${days} days ÷ 30`;
      return `${base} × ${time} = ₹${rupees(s.amount)}`;
    })
    .join(', then ');
}

function computeIntervalInterestPaise(
  principalNum: number,
  ratePmPct: number,
  daysCharged: number,
  compoundingMode: CreditCompoundingMode,
  steps: Step[] = []
): bigint {
  if (principalNum <= 0 || ratePmPct <= 0 || daysCharged <= 0) return 0n;
  const r = ratePmPct / 100;
  const months = daysCharged / 30;

  if (compoundingMode === 'COMPOUND_MONTHLY') {
    const amt = principalNum * (Math.pow(1 + r, months) - 1);
    steps.push({ base: principalNum, months, amount: amt });
    return BigInt(Math.max(0, Math.round(amt)));
  }
  if (compoundingMode === 'COMPOUND_HALF_YEARLY') {
    const fullSlabs = Math.floor(months / 6);
    const tail = months - fullSlabs * 6;
    let p = principalNum;
    const add = (m: number) => {
      steps.push({ base: p, months: m, amount: p * r * m });
      p += p * r * m;
    };
    for (let i = 0; i < fullSlabs; i++) add(6);
    if (tail > 0) add(tail);
    return BigInt(Math.max(0, Math.round(p - principalNum)));
  }
  if (compoundingMode === 'COMPOUND_YEARLY') {
    const fullYears = Math.floor(months / 12);
    const tail = months - fullYears * 12;
    let p = principalNum;
    const add = (m: number) => {
      steps.push({ base: p, months: m, amount: p * r * m });
      p += p * r * m;
    };
    for (let i = 0; i < fullYears; i++) add(12);
    if (tail > 0) add(tail);
    return BigInt(Math.max(0, Math.round(p - principalNum)));
  }
  // SIMPLE
  steps.push({ base: principalNum, months, amount: principalNum * r * months });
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

interface Period extends CreditTerms {
  untilMs: number;
  rate: number; // 0 while interest is off
  mode: CreditCompoundingMode;
}

const dayText = (utcMs: number) =>
  new Date(utcMs).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

function toPeriod(t: CreditTerms, untilMs: number): Period {
  const ratePm = Math.max(0, Number(t.ratePerMonthPct ?? 0));
  const on = t.chargeInterestIfOverdue !== undefined ? Boolean(t.chargeInterestIfOverdue) : ratePm > 0;
  return { ...t, untilMs, rate: on ? ratePm : 0, mode: t.compoundingMode || 'SIMPLE' };
}

/**
 * The day interest started. Once it has started under terms that charged it, a later
 * change of promised date does not undo it.
 */
function interestStart(periods: Period[], startUtc: number, asOfUtc: number): number | null {
  if (!periods.some((p) => p.rate > 0)) return null;
  for (let i = 0; i < periods.length; i++) {
    const p = periods[i];
    const last = i === periods.length - 1;
    if (!last && p.rate === 0) continue;
    const found = resolveInterestStartUtc({
      startUtc,
      promiseUtc: toUtcMidnightMs(p.promiseDate),
      asOfUtc: Math.min(asOfUtc, p.untilMs),
      graceDays: p.gracePeriodDays ?? 7,
      chargeInterest: true,
      policy: p.interestPolicy || 'INTEREST_FREE_IF_ON_TIME',
      trigger: p.interestStartTrigger,
      customStartDate: p.customInterestStartDate,
    }).effectiveStartUtc;
    if (found !== null) return found;
  }
  return null;
}

/**
 * Computes running-balance Khata period interest & payment allocations with full breakdown.
 */
export function computeCreditInterest(input: CreditInterestInput): CreditInterestResult {
  const startUtc = toUtcMidnightMs(input.agreementDate);
  const asOfUtc = toUtcMidnightMs(input.asOfDate);
  const daysSinceAgreement = Math.max(0, Math.floor((asOfUtc - startUtc) / 86400000));

  const periods: Period[] = [
    ...(input.earlierTerms ?? []).map((t) => toPeriod(t, toUtcMidnightMs(t.until))),
    toPeriod(input, Infinity),
  ];
  const current = periods[periods.length - 1];
  const promiseUtc = toUtcMidnightMs(current.promiseDate);
  const graceDays = current.gracePeriodDays ?? 7;
  const isOverdue = asOfUtc > promiseUtc + graceDays * 86400000;
  const daysOverdue = isOverdue ? Math.max(0, Math.floor((asOfUtc - promiseUtc) / 86400000)) : 0;
  const defaultAllocation: AllocationOrder = input.allocationOrder || 'INTEREST_FIRST';
  const effectiveStartUtc = input.closedUnpaid ? null : interestStart(periods, startUtc, asOfUtc);

  let currentPrincipal = input.principalPaise;
  let interestPool = 0n;
  let suggestedTotalInterestPaise = 0n;
  let totalPaidPrincipal = 0n;
  let totalPaidInterest = 0n;
  let totalWaivedInterest = 0n;
  let totalAccrualDays = 0;
  let writtenOffPaise = 0n;
  let interestForgonePaise = 0n;
  let recoveredPaise = 0n;
  let advanceHeldPaise = 0n;
  let writtenOff = false;

  const periodBreakdown: JamabandiScheduleRow[] = [];
  const add = (row: Partial<JamabandiScheduleRow> & Pick<JamabandiScheduleRow, 'rowType' | 'date' | 'eventDescription'>) => {
    periodBreakdown.push({
      stepNo: periodBreakdown.length + 1,
      formulaText: '',
      openingPrincipalPaise: currentPrincipal,
      interestAccruedPaise: 0n,
      paymentPaise: 0n,
      interestPaidPaise: 0n,
      waivedInterestPaise: 0n,
      principalPaidPaise: 0n,
      closingPrincipalPaise: currentPrincipal,
      closingInterestPoolPaise: interestPool,
      ...row,
    });
  };

  const first = periods[0];
  add({
    rowType: 'OPENING',
    date: toIsoDate(startUtc),
    eventDescription: 'Udhari given',
    formulaText: `Principal ₹${rupees(input.principalPaise)}${
      first.rate > 0 ? ` at ${first.rate}% a month (${first.mode === 'SIMPLE' ? 'simple' : 'compound'})` : ', interest off'
    }`,
  });

  let cursorUtc = effectiveStartUtc ?? startUtc;
  const continuous = input.interestRule !== 'RESTART';
  const running: Accrual = { principal: 0, unpaid: 0, capitalised: 0, months: 0 };

  /** One stretch of days under one set of terms. */
  const charge = (fromUtc: number, toUtc: number, p: Period) => {
    const segDays = Math.floor((toUtc - fromUtc) / 86400000);
    if (segDays <= 0) return;
    const steps: Step[] = [];
    let accrued = 0n;
    if (continuous) {
      running.principal = Number(currentPrincipal);
      running.unpaid = Number(interestPool);
      running.capitalised = Math.min(running.capitalised, running.unpaid);
      accrueMonths(running, (toUtc - effectiveStartUtc!) / 86400000 / 30, p.rate, p.mode, (base, months, amount) =>
        steps.push({ base, months, amount }),
      );
      accrued = BigInt(Math.max(0, Math.round(running.unpaid - Number(interestPool))));
    } else {
      accrued = computeIntervalInterestPaise(Number(currentPrincipal), p.rate, segDays, p.mode, steps);
    }
    if (accrued <= 0n) return;
    interestPool += accrued;
    suggestedTotalInterestPaise += accrued;
    totalAccrualDays += segDays;
    add({
      rowType: 'INTEREST_ACCRUAL',
      fromDate: toIsoDate(fromUtc),
      date: toIsoDate(toUtc),
      daysCharged: segDays,
      eventDescription: `Interest, ${segDays} days at ${p.rate}% a month`,
      formulaText: stepsText(steps, Number(currentPrincipal), p.rate, p.mode),
      interestAccruedPaise: accrued,
    });
  };

  const accrueUpTo = (targetUtc: number) => {
    if (effectiveStartUtc !== null && currentPrincipal > 0n && !writtenOff) {
      let from = Math.max(cursorUtc, effectiveStartUtc);
      while (from < targetUtc) {
        const p = periods.find((x) => from < x.untilMs)!;
        const to = Math.min(targetUtc, p.untilMs);
        charge(from, to, p);
        from = to;
      }
    }
    cursorUtc = Math.max(cursorUtc, targetUtc);
  };

  // Everything that happened, in order. On one day: new terms, payments, write-off, money recovered.
  const events: { utcMs: number; order: number; run: () => void }[] = [];

  periods.slice(0, -1).forEach((p, i) => {
    const next = periods[i + 1];
    if (p.untilMs > asOfUtc) return;
    const said = (t: Period) => (t.rate > 0 ? `${t.rate}% a month` : 'no interest');
    events.push({
      utcMs: p.untilMs,
      order: 0,
      run: () =>
        add({
          rowType: 'TERMS',
          date: toIsoDate(p.untilMs),
          eventDescription: 'Terms changed',
          formulaText: `${said(p)} → ${said(next)}, promised date ${dayText(toUtcMidnightMs(next.promiseDate))}`,
        }),
    });
  });

  for (const p of input.payments || []) {
    const utcMs = toUtcMidnightMs(p.date);
    if (utcMs > asOfUtc) continue;
    const recovery = p.paymentType === 'RECOVERY';
    events.push({
      utcMs,
      order: recovery ? 3 : 1,
      run: () => {
        const pAmt = BigInt(p.amountPaise);
        const advance = BigInt(p.advancePaise ?? 0n);
        const waived = BigInt(p.waivedInterestPaise ?? 0n);
        const extra = advance > 0n ? `, ₹${rupees(advance)} kept as advance` : '';
        const tail = p.note ? ` (${p.note})` : '';
        advanceHeldPaise += advance;

        if (recovery) {
          const back = BigInt(p.principalPaidPaise ?? 0n);
          recoveredPaise += back;
          totalPaidPrincipal += back;
          add({
            rowType: 'PAYMENT',
            date: toIsoDate(utcMs),
            eventDescription: `Recovered after write-off${tail}`,
            formulaText: `Received ₹${rupees(pAmt)}${extra}`,
            paymentPaise: pAmt,
          });
          return;
        }

        let pInterest = 0n;
        let pPrincipal = 0n;
        const before = currentPrincipal;
        if (p.principalPaidPaise !== undefined && p.interestPaidPaise !== undefined) {
          pInterest = BigInt(p.interestPaidPaise);
          pPrincipal = BigInt(p.principalPaidPaise);
        } else {
          const mode = (p.paymentType as AllocationOrder) || defaultAllocation;
          if (mode === 'PRINCIPAL_ONLY' || mode === 'PRINCIPAL_FIRST') {
            pPrincipal = pAmt <= currentPrincipal ? pAmt : currentPrincipal;
            pInterest = pAmt - pPrincipal;
          } else {
            pInterest = pAmt <= interestPool ? pAmt : interestPool;
            pPrincipal = pAmt - pInterest;
          }
        }
        const cleared = pInterest + waived;
        interestPool = interestPool > cleared ? interestPool - cleared : 0n;
        currentPrincipal = currentPrincipal > pPrincipal ? currentPrincipal - pPrincipal : 0n;
        totalPaidPrincipal += pPrincipal;
        totalPaidInterest += pInterest;
        totalWaivedInterest += waived;

        const what =
          pAmt === 0n
            ? 'Interest waived'
            : pPrincipal > 0n && pInterest > 0n
              ? 'Part payment'
              : pInterest > 0n
                ? 'Interest payment'
                : 'Principal payment';
        add({
          rowType: 'PAYMENT',
          date: toIsoDate(utcMs),
          eventDescription: (p.settlementNote ? `Payment (${p.settlementNote})` : what) + tail,
          formulaText: `Paid ₹${rupees(pAmt)}: interest ₹${rupees(pInterest)}, principal ₹${rupees(pPrincipal)}${
            waived > 0n ? `, waived ₹${rupees(waived)}` : ''
          }${extra}`,
          openingPrincipalPaise: before,
          paymentPaise: pAmt,
          interestPaidPaise: pInterest,
          waivedInterestPaise: waived,
          principalPaidPaise: pPrincipal,
        });
      },
    });
  }

  const writtenOffUtc = input.writtenOff ? toUtcMidnightMs(input.writtenOff.date) : null;
  if (writtenOffUtc !== null && writtenOffUtc <= asOfUtc) {
    events.push({
      utcMs: writtenOffUtc,
      order: 2,
      run: () => {
        writtenOffPaise = currentPrincipal;
        interestForgonePaise = interestPool;
        const before = currentPrincipal;
        currentPrincipal = 0n;
        interestPool = 0n;
        writtenOff = true;
        add({
          rowType: 'WRITE_OFF',
          date: toIsoDate(writtenOffUtc),
          eventDescription: 'Written off',
          formulaText: `Principal ₹${rupees(writtenOffPaise)}${
            interestForgonePaise > 0n ? ` and interest ₹${rupees(interestForgonePaise)}` : ''
          } given up`,
          openingPrincipalPaise: before,
        });
      },
    });
  }

  for (const e of events.sort((a, b) => a.utcMs - b.utcMs || a.order - b.order)) {
    accrueUpTo(e.utcMs);
    e.run();
  }
  accrueUpTo(asOfUtc);

  if (input.closedUnpaid && currentPrincipal > 0n) {
    const before = currentPrincipal;
    currentPrincipal = 0n;
    add({
      rowType: 'ADJUSTMENT',
      date: toIsoDate(startUtc),
      eventDescription: 'Closed, the bill was cancelled',
      formulaText: `₹${rupees(before)} is no longer owed`,
      openingPrincipalPaise: before,
    });
  }

  let interestNote: string;
  if (input.closedUnpaid) interestNote = 'Nothing is owed.';
  else if (writtenOff) interestNote = 'Written off. Interest has stopped.';
  else if (!periods.some((p) => p.rate > 0)) interestNote = 'No interest on this udhari.';
  else if (current.rate === 0) interestNote = 'Interest is off since the last change of terms.';
  else if (effectiveStartUtc !== null) interestNote = `Interest counted from ${dayText(effectiveStartUtc)}.`;
  else if (current.interestStartTrigger === 'CUSTOM_START_DATE' && current.customInterestStartDate) {
    interestNote = `No interest until ${dayText(toUtcMidnightMs(current.customInterestStartDate))}.`;
  } else {
    const fromSale = current.interestStartTrigger === 'RETROACTIVE_FROM_SALE_DATE';
    interestNote = `No interest until ${dayText(promiseUtc + graceDays * 86400000)}. If still unpaid then, it is counted from ${
      fromSale ? 'the sale date' : dayText(promiseUtc)
    }.`;
  }

  return {
    principalPaise: input.principalPaise,
    interestEnabled: current.rate > 0,
    isOverdue,
    daysSinceAgreement,
    daysOverdue,
    interestAccrualDays: totalAccrualDays,
    effectiveStartDate: effectiveStartUtc !== null ? toIsoDate(effectiveStartUtc) : null,
    effectiveMonths: Math.round((totalAccrualDays / 30) * 100) / 100,
    ratePerMonthPct: Math.max(0, Number(input.ratePerMonthPct ?? 0)),
    compoundingMode: current.mode,
    suggestedTotalInterestPaise,
    accruedInterestPaise: interestPool,
    totalPaidPrincipalPaise: totalPaidPrincipal,
    totalPaidInterestPaise: totalPaidInterest,
    totalWaivedInterestPaise: totalWaivedInterest,
    outstandingPrincipalPaise: currentPrincipal,
    totalOutstandingPayablePaise: currentPrincipal + interestPool,
    writtenOffPaise,
    interestForgonePaise,
    recoveredPaise,
    advanceHeldPaise,
    interestNote,
    schedule: periodBreakdown.filter((r) => r.rowType !== 'INTEREST_ACCRUAL'),
    periodBreakdown,
  };
}
