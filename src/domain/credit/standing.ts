// Implements: FR-CRD-09 | Screen: S-40 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §7.2, §7.3
// Good, Watch or Stop, always with the reasons; and how an instalment plan stands. Pure.

export type Standing = 'GOOD' | 'WATCH' | 'STOP';

export interface StandingInput {
  maxDaysLate: number;
  underWater: boolean;
  onTimePct: number | null; // of udhari already settled
  owedPaise: number;
  creditLimitPaise: number; // 0 means none set
  override?: Standing | null;
}

export function standingOf(i: StandingInput): { standing: Standing; reasons: string[] } {
  const stop: string[] = [];
  const watch: string[] = [];
  if (i.maxDaysLate > 90) stop.push(`${i.maxDaysLate} days late`);
  else if (i.maxDaysLate > 0) watch.push(`${i.maxDaysLate} days late`);
  if (i.underWater) stop.push('girvi owes more than the metal is worth');
  if (i.onTimePct !== null && i.onTimePct < 70) watch.push(`only ${i.onTimePct}% paid on time`);
  if (i.creditLimitPaise > 0 && i.owedPaise > i.creditLimitPaise) watch.push('over their credit limit');

  if (i.override) return { standing: i.override, reasons: ['set by the owner', ...stop, ...watch] };
  return { standing: stop.length ? 'STOP' : watch.length ? 'WATCH' : 'GOOD', reasons: [...stop, ...watch] };
}

export interface Instalments {
  eachPaise: number;
  everyDays: number;
  start: string; // yyyy-mm-dd, the first one
}

const DAY = 86_400_000;

/** The schedule of one udhari: how many are due by today, how many missed, and when the next is. */
export function instalmentState(plan: Instalments, principalPaise: number, paidPaise: number, today: string) {
  const count = Math.max(1, Math.ceil(principalPaise / plan.eachPaise));
  const dates = Array.from({ length: Math.min(count, 120) }, (_, i) => new Date(Date.parse(plan.start) + i * plan.everyDays * DAY).toISOString().slice(0, 10));
  const rows = dates.map((date, i) => ({ date, paise: Math.min(plan.eachPaise, principalPaise - i * plan.eachPaise) }));
  let covered = paidPaise;
  const marked = rows.map((r) => {
    const paid = covered >= r.paise;
    covered -= Math.min(covered, r.paise);
    return { ...r, paid };
  });
  return {
    rows: marked,
    missed: marked.filter((r) => !r.paid && r.date < today).length,
    next: marked.find((r) => !r.paid)?.date ?? null,
  };
}
