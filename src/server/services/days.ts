// Implements: FR-HOM-04 | Screen: S-04 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §2
// Opening, closing and reopening a business day. Expected cash is worked out here, never
// taken from the screen.
import { PayMode, Prisma, type BusinessDay } from '@prisma/client';
import { db } from '@/server/db';
import { addDays, todayInIndia } from '@/domain/dates';
import { cashInHandPaise, postCashDifference, setClosedThrough } from '@/server/services/dayClose';
import { getPeriodLockConfig } from '@/server/services/periodLock';
import { writeLog } from '@/server/services/activityLog';

type Client = Prisma.TransactionClient | typeof db;

export class DayError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

const day = (d: Date) => d.toISOString().slice(0, 10);
const rs = (p: bigint) => `₹${(Number(p < 0n ? -p : p) / 100).toLocaleString('en-IN')}`;

export async function dayRules(client: Client = db) {
  const rows = await client.setting.findMany({ where: { key: { in: ['day.lockOnClose', 'day.differenceLimitRupees'] } } });
  const value = new Map(rows.map((r) => [r.key, r.value]));
  return {
    lockOnClose: value.get('day.lockOnClose') === true,
    limitPaise: BigInt(Math.round(Number(value.get('day.differenceLimitRupees') ?? 500) * 100)),
  };
}

export const dayRow = (date: string, client: Client = db) => client.businessDay.findUnique({ where: { date: new Date(date) } });

/** Earlier days on which money moved, or which were opened, and were never closed. */
export async function unclosedDays(today = todayInIndia()) {
  const last = await db.businessDay.findFirst({ where: { state: 'CLOSED', date: { lt: new Date(today) } }, orderBy: { date: 'desc' } });
  const lock = await getPeriodLockConfig();
  // Before day closing was first used, only yesterday is chased
  const since = [last ? day(last.date) : '', lock.closedThroughDate ?? ''].sort().pop() || addDays(today, -2);
  const [moved, opened] = await Promise.all([
    db.payment.groupBy({ by: ['businessDate'], where: { businessDate: { gt: new Date(since), lt: new Date(today) } } }),
    db.businessDay.findMany({ where: { state: 'OPEN', date: { gt: new Date(since), lt: new Date(today) } } }),
  ]);
  const closed = await db.businessDay.findMany({ where: { state: 'CLOSED', date: { gt: new Date(since) } } });
  const done = new Set(closed.map((c) => day(c.date)));
  return [...new Set([...moved.map((m) => day(m.businessDate)), ...opened.map((o) => day(o.date))])].filter((d) => !done.has(d)).sort().slice(-7);
}

/** Cash that moved after the day was counted, which the next opening must expect. */
export async function afterCloseCash(row: BusinessDay, client: Client = db) {
  if (!row.closedAt) return { count: 0, netPaise: 0n };
  const later = await client.payment.findMany({ where: { mode: PayMode.CASH, businessDate: row.date, createdAt: { gt: row.closedAt } } });
  return { count: later.length, netPaise: later.reduce((n, p) => n + (p.direction === 'IN' ? p.amountPaise : -p.amountPaise), 0n) };
}

interface Actor {
  id: string;
  name: string;
  role: string;
}

export async function openDay(tx: Prisma.TransactionClient, input: { actor: Actor; countedPaise: bigint; reason: string; counts: unknown }) {
  const today = todayInIndia();
  if (await dayRow(today, tx)) throw new DayError('Today is already opened');
  const expected = await cashInHandPaise(tx, today);
  const difference = input.countedPaise - expected;
  if (difference !== 0n) {
    if (!input.reason.trim()) throw new DayError(`The count is ${rs(difference)} ${difference > 0n ? 'more' : 'less'} than expected. Say why.`);
    await postCashDifference(tx, difference, today, `opening: ${input.reason.trim()}`, input.actor.id);
  }
  const row = await tx.businessDay.create({
    data: {
      date: new Date(today),
      state: 'OPEN',
      openedAt: new Date(),
      openedById: input.actor.id,
      openingExpectedPaise: expected,
      openingCountedPaise: input.countedPaise,
      openingReason: input.reason.trim() || null,
      details: JSON.stringify({ opening: input.counts }),
    },
  });
  await log(tx, input.actor, row, 'DAY_OPENED', input.reason, { expected: Number(expected) / 100, counted: Number(input.countedPaise) / 100 });
  return row;
}

export async function closeDay(
  tx: Prisma.TransactionClient,
  input: { actor: Actor; date: string; countedPaise: bigint | null; reason: string; counts: unknown; checks: Record<string, boolean>; skipCount: boolean },
) {
  const today = todayInIndia();
  if (input.date > today) throw new DayError('That day has not come yet');
  const existing = await dayRow(input.date, tx);
  if (existing?.state === 'CLOSED') throw new DayError('This day is already closed');
  const past = input.date < today;
  // Money counted today cannot say what was in the drawer on an earlier day
  const skip = input.skipCount || past;
  if (skip) {
    if (!['OWNER', 'MANAGER'].includes(input.actor.role)) throw new DayError('Ask a manager to close a day without counting', 403);
    if (!input.reason.trim()) throw new DayError('Say why this day is closed without a count');
  } else {
    if (input.countedPaise === null) throw new DayError('Count the drawer first. Tick "drawer is empty" if it has nothing.');
    if (!input.checks.stock || !input.checks.packets) throw new DayError('Confirm the stock and girvi packet checks');
  }

  const rules = await dayRules(tx);
  const expected = await cashInHandPaise(tx, input.date);
  if (!skip && expected < 0n) throw new DayError(`The books show ${rs(expected)} less than nothing in the drawer. Find the missing entry in the cash book first.`);
  const counted = skip ? null : input.countedPaise!;
  const difference = counted === null ? 0n : counted - expected;
  if (difference !== 0n) {
    if (!input.reason.trim()) throw new DayError(`The drawer is ${rs(difference)} ${difference > 0n ? 'over' : 'short'}. Say why.`);
    const size = difference < 0n ? -difference : difference;
    if (size > rules.limitPaise && input.actor.role !== 'OWNER') {
      throw new DayError(`A difference above ${rs(rules.limitPaise)} needs the owner`, 403);
    }
    await postCashDifference(tx, difference, input.date, input.reason.trim(), input.actor.id);
  }

  const data = {
    state: 'CLOSED',
    closedAt: new Date(),
    closedById: input.actor.id,
    expectedPaise: expected,
    countedPaise: counted,
    differencePaise: difference,
    reason: input.reason.trim() || null,
    details: JSON.stringify({ ...safeJson(existing?.details), closing: input.counts, checks: input.checks }),
  };
  const row = await tx.businessDay.upsert({ where: { date: new Date(input.date) }, update: data, create: { date: new Date(input.date), ...data } });

  // Earlier days are sealed. Today stays open to late bills unless the owner asks otherwise.
  const through = rules.lockOnClose || past ? input.date : addDays(input.date, -1);
  const lock = await getPeriodLockConfig(tx);
  if (!lock.closedThroughDate || lock.closedThroughDate < through) await setClosedThrough(tx, through, input.actor.id);

  await log(tx, input.actor, row, 'DAY_CLOSED', input.reason, {
    expected: Number(expected) / 100,
    counted: counted === null ? null : Number(counted) / 100,
    difference: Number(difference) / 100,
  });
  return row;
}

export async function reopenDay(tx: Prisma.TransactionClient, input: { actor: Actor; date: string; reason: string }) {
  if (input.actor.role !== 'OWNER') throw new DayError('Only the owner can reopen a day', 403);
  if (!input.reason.trim()) throw new DayError('Give a reason for reopening');
  const row = await dayRow(input.date, tx);
  if (!row || row.state !== 'CLOSED') throw new DayError('That day is not closed');
  const newer = await tx.businessDay.findFirst({ where: { state: 'CLOSED', date: { gt: row.date } } });
  if (newer) throw new DayError(`Reopen ${day(newer.date)} first: later days are closed after this one`);

  const details = safeJson(row.details);
  const history = Array.isArray(details.reopened) ? details.reopened : [];
  history.push({ at: new Date().toISOString(), by: input.actor.name, reason: input.reason.trim(), wasCounted: row.countedPaise === null ? null : Number(row.countedPaise) / 100 });
  const updated = await tx.businessDay.update({
    where: { id: row.id },
    data: { state: 'OPEN', closedAt: null, closedById: null, details: JSON.stringify({ ...details, reopened: history }) },
  });
  const lock = await getPeriodLockConfig(tx);
  if (lock.closedThroughDate && lock.closedThroughDate >= input.date) await setClosedThrough(tx, addDays(input.date, -1), input.actor.id);
  await log(tx, input.actor, updated, 'DAY_REOPENED', input.reason, {});
  return updated;
}

export function safeJson(text: string | null | undefined): Record<string, any> {
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return {};
  }
}

const log = (tx: Prisma.TransactionClient, actor: Actor, row: BusinessDay, action: string, reason: string, after: object) =>
  writeLog({
    tx,
    userId: actor.id,
    module: 'CASHBOOK',
    entityType: 'BUSINESS_DAY',
    entityId: day(row.date),
    action,
    businessDate: row.date,
    severity: action === 'DAY_REOPENED' ? 'WARN' : 'INFO',
    reasonText: reason.trim() || undefined,
    after: { date: day(row.date), ...after },
  });
