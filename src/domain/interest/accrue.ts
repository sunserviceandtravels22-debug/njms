// Implements: FR-GIR-05, FR-CRD-04 | Doc: docs/plans/2026-12-29-part3-bills-receipts-khata-calculations.md §5
// The one interest rule used by girvi and udhari. Months are counted from the day interest
// started, and interest is added to the principal at fixed boundaries (every 6 or 12
// months, or continuously for monthly compounding). Paying something never restarts them.

export type AccrualMode = 'SIMPLE' | 'COMPOUND_MONTHLY' | 'COMPOUND_HALF_YEARLY' | 'COMPOUND_YEARLY';

export interface Accrual {
  principal: number; // paise still lent
  unpaid: number; // interest due
  capitalised: number; // part of the due interest that now earns interest itself
  months: number; // months already charged
}

const COMPOUND_EVERY: Partial<Record<AccrualMode, number>> = {
  COMPOUND_HALF_YEARLY: 6,
  COMPOUND_YEARLY: 12,
};

/** Charge interest up to `targetMonths`. Changes the state it is given. */
export function accrueMonths(
  s: Accrual,
  targetMonths: number,
  ratePerMonthPct: number,
  mode: AccrualMode,
  onStep?: (base: number, months: number, amount: number) => void,
) {
  const rate = ratePerMonthPct / 100;
  const every = COMPOUND_EVERY[mode];
  while (s.months < targetMonths) {
    const boundary = every ? (Math.floor(s.months / every + 1e-9) + 1) * every : Infinity;
    const next = Math.min(targetMonths, boundary);
    const base = s.principal + s.capitalised;
    const before = s.unpaid;
    if (mode === 'COMPOUND_MONTHLY') {
      s.unpaid += base * (Math.pow(1 + rate, next - s.months) - 1);
      s.capitalised = Math.max(0, s.unpaid);
    } else {
      s.unpaid += base * rate * (next - s.months);
      if (next === boundary) s.capitalised = Math.max(0, s.unpaid);
    }
    onStep?.(base, next - s.months, s.unpaid - before);
    s.months = next;
  }
}

/** Interest paid or waived comes off the due interest, including any that was capitalised. */
export function clearInterest(s: Accrual, paid: number) {
  const used = Math.min(paid, Math.max(0, s.unpaid));
  s.unpaid -= used;
  s.capitalised = Math.min(s.capitalised, Math.max(0, s.unpaid));
  return used;
}
