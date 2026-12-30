// Implements: FR-HOM-05 | Screen: S-05 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §10
// The work list, and recording what a person did about an item.
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { guard } from '@/server/guard';
import { todayInIndia } from '@/domain/dates';
import { GROUP_WORDS, rank, type Group, type Level } from '@/domain/work/work';
import { urgentCount, workList, type ListedItem } from '@/server/services/workList';
import { writeLog } from '@/server/services/activityLog';

export const dynamic = 'force-dynamic';

const PAGE = 50;
const isBoss = (role: string) => role === 'OWNER' || role === 'MANAGER';
const total = (list: ListedItem[]) => list.reduce((n, i) => n + i.amountPaise, 0);

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    const q = req.nextUrl.searchParams;
    const { items, failed, today } = await workList(isBoss(user.role));
    const open = items.filter((i) => i.state === 'open');
    const urgent = urgentCount(items);
    const tiles = (Object.keys(GROUP_WORDS) as Group[]).map((group) => {
      const list = open.filter((i) => i.group === group);
      return { group, label: GROUP_WORDS[group], count: list.length, amountPaise: total(list) };
    });

    if (q.get('view') === 'brief') {
      return NextResponse.json({ ok: true, data: { urgent, tiles, top: open.slice(0, 5), failed } });
    }

    const view = q.get('view') || 'open';
    let list =
      view === 'stuck' ? items.filter((i) => i.stuck) : view === 'later' ? items.filter((i) => i.state === 'later' || i.state === 'promised') : view === 'dismissed' ? items.filter((i) => i.state === 'dismissed') : open;
    const search = q.get('q')?.trim().toLowerCase() ?? '';
    const group = q.get('group');
    if (group) list = list.filter((i) => i.group === group);
    if (search) list = list.filter((i) => [i.title, i.why, i.customerName, i.phone].some((v) => v?.toLowerCase().includes(search)));
    const minDays = Number(q.get('minDays')) || 0;
    if (minDays) list = list.filter((i) => i.days >= minDays);

    const rules = [...new Map(list.map((i) => [i.rule, i.label])).entries()].map(([rule, label]) => {
      const inRule = list.filter((i) => i.rule === rule);
      return { rule, label, count: inRule.length, amountPaise: total(inRule), level: inRule.reduce<Level>((top, i) => (rank(i.level) < rank(top) ? i.level : top), 'TIDY') };
    });
    const rule = q.get('rule');
    if (rule) list = list.filter((i) => i.rule === rule);
    const sort = q.get('sort');
    if (sort === 'amount') list = [...list].sort((a, b) => b.amountPaise - a.amountPaise);
    if (sort === 'days') list = [...list].sort((a, b) => b.days - a.days);

    // One person, all their matters, so one call covers them
    const byCustomer = [...list.reduce((map, i) => {
      if (!i.customerId) return map;
      return map.set(i.customerId, [...(map.get(i.customerId) ?? []), i]);
    }, new Map<string, ListedItem[]>())].map(([customerId, theirs]) => ({
      customerId,
      name: theirs[0].customerName,
      phone: theirs[0].phone,
      count: theirs.length,
      amountPaise: Math.max(...theirs.map((i) => i.amountPaise)),
      level: theirs[0].level,
      items: theirs,
    }));

    const page = Math.max(1, Number(q.get('page')) || 1);
    const customers = q.get('by') === 'customer';
    const count = customers ? byCustomer.length : list.length;

    return NextResponse.json({
      ok: true,
      data: {
        today,
        urgent,
        tiles,
        rules,
        failed,
        items: customers ? [] : list.slice((page - 1) * PAGE, page * PAGE),
        customers: customers ? byCustomer.slice((page - 1) * PAGE, page * PAGE) : [],
        page,
        total: count,
        totalPages: Math.max(1, Math.ceil(count / PAGE)),
      },
    });
  } catch (error: any) {
    console.error('Work list error:', error);
    return NextResponse.json({ ok: false, error: 'Could not build the work list' }, { status: 500 });
  }
}

const ACTIONS = ['outcome', 'later', 'dismiss', 'handle', 'reopen'];
const OUTCOMES: Record<string, string> = { PAID: 'Paid', PROMISED: 'Promised', ASKED_TIME: 'Asked for time', NO_ANSWER: 'No answer', WRONG_NUMBER: 'Wrong number', DISPUTES: 'Disputes it', MESSAGED: 'Message sent' };

async function handlePOST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const action = String(body.action);
  const keys: string[] = (Array.isArray(body.keys) ? body.keys : []).map(String).slice(0, 200);
  if (!ACTIONS.includes(action) || !keys.length) return NextResponse.json({ ok: false, error: 'Choose what to do' }, { status: 400 });

  const items = (await workList(isBoss(user.role))).items.filter((i) => keys.includes(i.key));
  const today = todayInIndia();
  const inDays = (n: number) => new Date(Date.parse(today) + n * 86_400_000);
  const text = (v: unknown) => String(v ?? '').trim().slice(0, 255);

  const data: Record<string, unknown> = {};
  if (action === 'reopen') Object.assign(data, { snoozeUntil: null, snoozeRank: null, dismissedAt: null, dismissReason: null, dismissedAmountPaise: null, promiseDate: null, promisePaise: null });
  if (action === 'handle') data.handlerId = body.release ? null : user.id;
  if (action === 'later') {
    const until = String(body.until || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(until) || until <= today) return NextResponse.json({ ok: false, error: 'Choose a later date' }, { status: 400 });
    data.snoozeUntil = new Date(until);
  }
  if (action === 'dismiss') {
    if (!text(body.reason)) return NextResponse.json({ ok: false, error: 'Say why it is being dismissed' }, { status: 400 });
    Object.assign(data, { dismissedAt: new Date(), dismissReason: text(body.reason) });
  }
  const outcome = action === 'outcome' ? String(body.outcome) : null;
  if (action === 'outcome') {
    if (!OUTCOMES[outcome!]) return NextResponse.json({ ok: false, error: 'Choose what happened' }, { status: 400 });
    Object.assign(data, { outcome, lastContactAt: new Date() });
    if (outcome === 'PROMISED') {
      const date = String(body.promiseDate || '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < today) return NextResponse.json({ ok: false, error: 'Enter the promised date' }, { status: 400 });
      Object.assign(data, { promiseDate: new Date(date), promisePaise: body.promiseRupees ? BigInt(Math.round(Number(body.promiseRupees) * 100)) : null });
    }
    if (outcome === 'ASKED_TIME') data.snoozeUntil = inDays(7);
    if (outcome === 'NO_ANSWER' || outcome === 'MESSAGED') data.snoozeUntil = inDays(1);
  }
  if (text(body.note)) data.note = text(body.note);

  await db.$transaction(async (tx) => {
    for (const item of items) {
      const own = {
        ...data,
        updatedById: user.id,
        ...(data.snoozeUntil ? { snoozeRank: rank(item.level) } : {}),
        ...(action === 'dismiss' ? { dismissedAmountPaise: BigInt(item.amountPaise) } : {}),
      };
      await tx.workNote.upsert({ where: { key: item.key }, update: own, create: { key: item.key, ...own } });
    }
    // A call is also part of the customer's own history, once
    const called = items.find((i) => i.customerId && i.phone);
    if (action === 'outcome' && called) {
      await tx.customerContactLog.create({
        data: { customerId: called.customerId!, callerUserId: user.id, phoneDialed: called.phone!.slice(0, 20), callOutcome: outcome!, promisedVisitDate: (data.promiseDate as Date) ?? null, notes: [called.label, text(body.note)].filter(Boolean).join(' · ') },
      });
    }
    await writeLog({ tx, userId: user.id, module: 'SYSTEM', entityType: 'WORK_ITEM', entityId: keys[0].slice(0, 40), action: `WORK_${action.toUpperCase()}`, after: { items: items.length, outcome: outcome ?? undefined, keys: keys.slice(0, 10).join(', ') }, reasonText: text(body.reason) || undefined });
  });

  return NextResponse.json({ ok: true, data: { changed: items.length } });
}

export const POST = guard('OWN_WORK', handlePOST);
