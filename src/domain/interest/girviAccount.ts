// Implements: FR-GIR-05, FR-GIR-07 | Screen: S-52 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §7
// Girvi dues from dated events: interest runs on the principal outstanding at the time,
// and interest already paid or waived is deducted.
import {
  applyPartialMonthRule,
  computeElapsedDuration,
  type InterestMode,
  type PartialMonthRule,
} from './girviInterest';

export interface GirviAdvance {
  id: string;
  seqNo: number;
  kind: string;
  date: Date | string;
  amountPaise: bigint;
  ratePerMonthPct: number;
  interestMode: InterestMode;
}

export interface GirviReceipt {
  date: Date | string;
  principalPaise: bigint;
  interestPaise: bigint; // paid or waived
}

export interface GirviAccountInput {
  advances: GirviAdvance[];
  receipts: GirviReceipt[];
  asOfDate: Date | string;
  partialMonthRule?: PartialMonthRule;
  minMonths?: number;
  gracePeriodDays?: number;
}

export interface GirviAccountTranche extends GirviAdvance {
  principalOpenPaise: bigint;
  interestDuePaise: bigint;
  effectiveMonths: number;
}

export interface GirviAccount {
  principalOpenPaise: bigint;
  interestDuePaise: bigint;
  extraReceivedPaise: bigint; // interest taken beyond what was due
  totalPayablePaise: bigint;
  tranches: GirviAccountTranche[];
}

const COMPOUND_EVERY: Partial<Record<InterestMode, number>> = {
  COMPOUND_HALF_YEARLY: 6,
  COMPOUND_YEARLY: 12,
};

const day = (d: Date | string) => {
  const x = new Date(d);
  return Date.UTC(x.getFullYear(), x.getMonth(), x.getDate());
};

interface State {
  advance: GirviAdvance;
  principal: number;
  unpaid: number; // interest due
  capitalised: number; // part of unpaid that now earns interest
  months: number; // months already charged, counted from the advance date
}

export function calculateGirviAccount(input: GirviAccountInput): GirviAccount {
  const { partialMonthRule = 'PRORATA_DAYS', minMonths = 1, gracePeriodDays = 0 } = input;

  const monthsAt = (start: Date | string, at: Date | string) => {
    const days = Math.max(1, computeElapsedDuration(start, at).totalDays - gracePeriodDays);
    return Math.max(minMonths, applyPartialMonthRule(Math.floor(days / 30), days % 30, partialMonthRule));
  };

  const accrue = (s: State, at: Date | string) => {
    const target = monthsAt(s.advance.date, at);
    const rate = s.advance.ratePerMonthPct / 100;
    const every = COMPOUND_EVERY[s.advance.interestMode];
    while (s.months < target) {
      const boundary = every ? (Math.floor(s.months / every) + 1) * every : Infinity;
      const next = Math.min(target, boundary);
      const base = s.principal + s.capitalised;
      if (s.advance.interestMode === 'COMPOUND_MONTHLY') {
        s.unpaid += base * (Math.pow(1 + rate, next - s.months) - 1);
        s.capitalised = Math.max(0, s.unpaid);
      } else {
        s.unpaid += base * rate * (next - s.months);
        if (next === boundary) s.capitalised = Math.max(0, s.unpaid);
      }
      s.months = next;
    }
  };

  const asOf = day(input.asOfDate);
  const advances = input.advances
    .filter((a) => day(a.date) <= asOf)
    .sort((a, b) => day(a.date) - day(b.date) || a.seqNo - b.seqNo);
  const receipts = input.receipts.filter((r) => day(r.date) <= asOf).sort((a, b) => day(a.date) - day(b.date));

  const states: State[] = [];
  let pending = 0;
  const open = (until: number) => {
    while (pending < advances.length && day(advances[pending].date) <= until) {
      const advance = advances[pending++];
      states.push({ advance, principal: Number(advance.amountPaise), unpaid: 0, capitalised: 0, months: 0 });
    }
  };

  let extra = 0;
  for (const receipt of receipts) {
    open(day(receipt.date));
    states.forEach((s) => s.principal + s.unpaid > 0.5 && accrue(s, receipt.date));

    let interest = Number(receipt.interestPaise);
    let principal = Number(receipt.principalPaise);
    for (const s of states) {
      const pay = Math.min(interest, Math.max(0, s.unpaid));
      s.unpaid -= pay;
      s.capitalised = Math.min(s.capitalised, Math.max(0, s.unpaid));
      interest -= pay;
    }
    extra += interest;
    for (const s of states) {
      const pay = Math.min(principal, s.principal);
      s.principal -= pay;
      principal -= pay;
    }
  }

  open(asOf);
  states.forEach((s) => s.principal + s.unpaid > 0.5 && accrue(s, input.asOfDate));

  const tranches = states.map((s) => ({
    ...s.advance,
    principalOpenPaise: BigInt(Math.round(s.principal)),
    interestDuePaise: BigInt(Math.round(s.unpaid)),
    effectiveMonths: Math.round(s.months * 100) / 100,
  }));
  const principalOpenPaise = tranches.reduce((n, t) => n + t.principalOpenPaise, 0n);
  const net = tranches.reduce((n, t) => n + t.interestDuePaise, 0n) - BigInt(Math.round(extra));
  const interestDuePaise = net > 0n ? net : 0n;

  return {
    principalOpenPaise,
    interestDuePaise,
    extraReceivedPaise: net < 0n ? -net : 0n,
    totalPayablePaise: principalOpenPaise + interestDuePaise,
    tranches,
  };
}
