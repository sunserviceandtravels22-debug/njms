// Implements: FR-CUS-09 | Screen: S-21 | Doc: docs/plans/2026-12-30-part10c-customer-360-lending-room.md §2
// Can this customer be lent more? Metal held for them against everything they owe.
// Whole paise throughout. Pure, so the "what if" on screen uses the same sum as the server.

export interface LendingInput {
  goldValuePaise: number; // metal held, at the girvi rate
  silverValuePaise: number;
  goldLimitPct: number;
  silverLimitPct: number;
  girviPrincipalPaise: number;
  girviInterestPaise: number;
  udhariPaise: number; // with interest to today
  shortfallPaise: number; // left unpaid after an auction
  freeAdvancePaise: number; // their money with you, not promised to an order
  surplusOwedPaise: number;
  monthlyInterestPaise: number; // what the dues grow by in a month
  newRatePct: number; // per month, on money lent now
}

export interface LendingPosition {
  valuePaise: number;
  owedPaise: number;
  ceilingPaise: number;
  roomPaise: number; // negative: over by this much
  coverPct: number | null;
}

export function position(i: LendingInput): LendingPosition {
  const valuePaise = i.goldValuePaise + i.silverValuePaise;
  const owedPaise = Math.max(0, i.girviPrincipalPaise + i.girviInterestPaise + i.udhariPaise + i.shortfallPaise - i.freeAdvancePaise - i.surplusOwedPaise);
  const ceilingPaise = Math.round((i.goldValuePaise * i.goldLimitPct + i.silverValuePaise * i.silverLimitPct) / 100);
  return {
    valuePaise,
    owedPaise,
    ceilingPaise,
    roomPaise: ceilingPaise - owedPaise,
    coverPct: valuePaise > 0 ? Math.round((owedPaise / valuePaise) * 1000) / 10 : null,
  };
}

const toHundredRupees = (paise: number) => Math.floor(Math.max(0, paise) / 10_000) * 10_000;

/** How much can be lent and still be inside the limit after this many months with nothing paid. */
export function lendable(i: LendingInput, months: number) {
  const p = position(i);
  if (months === 0) return Math.max(0, p.roomPaise);
  return toHundredRupees((p.roomPaise - i.monthlyInterestPaise * months) / (1 + (i.newRatePct / 100) * months));
}

export const suggestions = (i: LendingInput) => ({ most: lendable(i, 0), usual: lendable(i, 3), careful: lendable(i, 6) });

/** Value of new ornaments needed before this amount fits, at the gold limit. */
export function extraValueNeeded(i: LendingInput, amountPaise: number) {
  const p = position(i);
  const short = p.owedPaise + amountPaise - p.ceilingPaise;
  return short <= 0 || i.goldLimitPct <= 0 ? 0 : Math.round((short * 100) / i.goldLimitPct);
}

/** What must be paid first so that what stays behind still covers the rest. */
export function mustPayToRelease(i: LendingInput, released: { goldValuePaise: number; silverValuePaise: number }) {
  const left = position({ ...i, goldValuePaise: Math.max(0, i.goldValuePaise - released.goldValuePaise), silverValuePaise: Math.max(0, i.silverValuePaise - released.silverValuePaise) });
  return Math.max(0, left.owedPaise - left.ceilingPaise);
}

export type AnswerKind = 'YES' | 'YES_AFTER' | 'NEW_ORNAMENTS' | 'OVER' | 'UNSECURED';

export interface Answer {
  kind: AnswerKind;
  amountPaise: number; // lendable, or for OVER the amount over
}

export function answer(i: LendingInput, blockers: string[]): Answer {
  const p = position(i);
  if (p.valuePaise === 0 && p.owedPaise > 0) return { kind: 'UNSECURED', amountPaise: p.owedPaise };
  if (p.roomPaise < 0) return { kind: 'OVER', amountPaise: -p.roomPaise };
  if (p.roomPaise < 10_000) return { kind: 'NEW_ORNAMENTS', amountPaise: 0 };
  return { kind: blockers.length ? 'YES_AFTER' : 'YES', amountPaise: p.roomPaise };
}
