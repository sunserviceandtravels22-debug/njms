// Implements: FR-HOM-05 | Screen: S-05 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §10
// What needs a person: how urgent it is, what to do next, and whether it is put aside. Pure.

export type Level = 'NOW' | 'TODAY' | 'SOON' | 'TIDY';
export type Group = 'COLLECT' | 'PAY' | 'GOODS' | 'SHOP';

export const LEVELS: Level[] = ['NOW', 'TODAY', 'SOON', 'TIDY'];
export const rank = (level: Level) => LEVELS.indexOf(level);

export const LEVEL_WORDS: Record<Level, string> = { NOW: 'Now', TODAY: 'Today', SOON: 'Soon', TIDY: 'Tidy up' };
export const GROUP_WORDS: Record<Group, string> = { COLLECT: 'Collect', PAY: 'Pay', GOODS: 'Goods', SHOP: 'Shop' };

export interface WorkItem {
  key: string; // rule:record
  rule: string;
  label: string; // the rule, in words
  group: Group;
  level: Level;
  title: string;
  why: string;
  amountPaise: number;
  days: number; // late by; negative means due in
  href: string;
  customerId?: string | null;
  customerName?: string | null;
  phone?: string | null;
  next?: string | null;
}

/** The step due after this many days, from "3, 7, 30, 90" and the words for each. */
export function nextStep(days: number, gaps: number[], words: string[]) {
  let step = 0;
  while (step < gaps.length && days >= gaps[step]) step++;
  return words[Math.min(step, words.length - 1)];
}

export interface Note {
  snoozeUntil: string | null;
  snoozeRank: number | null;
  dismissedAmountPaise: number | null;
  dismissed: boolean;
  promiseDate: string | null;
}

export type State = 'open' | 'later' | 'promised' | 'dismissed';

/** A matter put aside comes back if it gets worse; a dismissed one if its figures change. */
export function stateOf(item: Pick<WorkItem, 'level' | 'amountPaise'>, note: Note | undefined, today: string): State {
  if (!note) return 'open';
  if (note.dismissed && note.dismissedAmountPaise === item.amountPaise) return 'dismissed';
  if (note.promiseDate && note.promiseDate >= today) return 'promised';
  if (note.snoozeUntil && note.snoozeUntil > today && rank(item.level) >= (note.snoozeRank ?? rank(item.level))) return 'later';
  return 'open';
}
