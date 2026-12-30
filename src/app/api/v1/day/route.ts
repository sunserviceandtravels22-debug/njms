// Implements: FR-HOM-04 | Screen: S-04 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §2
// Where today stands, and opening, closing or reopening a day.
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { todayInIndia } from '@/domain/dates';
import { guard } from '@/server/guard';
import { PinGate } from '@/server/auth/pinGate';
import { cashInHandPaise } from '@/server/services/dayClose';
import { placesOverview } from '@/server/services/places';
import { urgentCount, workList } from '@/server/services/workList';
import { afterCloseCash, closeDay, DayError, dayRow, dayRules, openDay, reopenDay, safeJson, unclosedDays } from '@/server/services/days';

export const dynamic = 'force-dynamic';

const text = (v: bigint | null | undefined) => (v === null || v === undefined ? null : v.toString());

export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  const today = todayInIndia();
  // The header only needs to know whether today is open
  if (req.nextUrl.searchParams.get('brief') === '1') {
    return NextResponse.json({ ok: true, data: { state: (await dayRow(today))?.state ?? 'NOT_OPENED' } });
  }
  const date = new Date(today);

  const [row, previous, expected, rules, unclosed, payments, cheques, handovers, recalls, trays, counted, history] = await Promise.all([
    dayRow(today),
    db.businessDay.findFirst({ where: { date: { lt: date }, state: 'CLOSED', countedPaise: { not: null } }, orderBy: { date: 'desc' } }),
    cashInHandPaise(db, today),
    dayRules(),
    unclosedDays(today),
    db.payment.findMany({ where: { businessDate: date }, select: { direction: true, mode: true, amountPaise: true } }),
    db.payment.count({ where: { chequeStatus: 'PENDING' } }),
    db.girviLoan.count({ where: { handoverState: { in: ['PAID_AWAITING_RELEASE', 'READY_TO_HAND_OVER'] } } }),
    db.repledgeLink.count({ where: { recallStatus: { in: ['REQUESTED', 'REPAYING', 'IN_TRANSIT'] }, returnedOn: null } }),
    // Dabbas weighed now and then are not part of the daily round
    db.tray.count({ where: { active: true, placeId: null } }),
    db.trayCount.findMany({ where: { businessDate: date }, distinct: ['trayId'], select: { trayId: true } }),
    db.businessDay.findMany({ orderBy: { date: 'desc' }, take: 30 }),
  ]);
  const overview = await placesOverview(db);
  const shown = new Set(['SHOWCASE', 'COUNTER']);
  const byId = new Map(overview.places.map((p) => [p.id, p]));
  const isOut = (id: string | null): boolean => {
    const p = id ? byId.get(id) : undefined;
    return p ? shown.has(p.kind) || isOut(p.parentId) : false;
  };
  const stillOut = [
    ...overview.places.filter((p) => p.dailyOut && isOut(p.parentId)).map((p) => `${p.code ?? ''} ${p.name}`.trim()),
    ...overview.basket.map((b) => `${b.tagNo} (shown basket)`),
  ];
  const users = await db.user.findMany({ where: { id: { in: history.flatMap((h) => [h.openedById, h.closedById]).filter(Boolean) as string[] } }, select: { id: true, name: true } });
  const name = (id: string | null) => users.find((u) => u.id === id)?.name ?? '';

  const total = (mode: string[], direction: string) =>
    payments.filter((p) => mode.includes(p.mode) && p.direction === direction).reduce((n, p) => n + p.amountPaise, 0n);
  const after = row ? await afterCloseCash(row) : { count: 0, netPaise: 0n };
  const sinceLast = previous ? await afterCloseCash(previous) : { count: 0, netPaise: 0n };

  return NextResponse.json({
    ok: true,
    data: {
      date: today,
      role: user.role,
      state: row?.state ?? 'NOT_OPENED',
      opened: Boolean(row?.openedAt),
      expectedPaise: expected.toString(),
      rules: { lockOnClose: rules.lockOnClose, limitPaise: rules.limitPaise.toString() },
      previous: previous
        ? { date: previous.date.toISOString().slice(0, 10), countedPaise: text(previous.countedPaise), afterCount: sinceLast.count, afterPaise: sinceLast.netPaise.toString() }
        : null,
      closed: row?.state === 'CLOSED' ? { expectedPaise: text(row.expectedPaise), countedPaise: text(row.countedPaise), differencePaise: text(row.differencePaise), by: name(row.closedById), afterCount: after.count, afterPaise: after.netPaise.toString() } : null,
      unclosed,
      money: {
        cashIn: total(['CASH'], 'IN').toString(),
        cashOut: total(['CASH'], 'OUT').toString(),
        upiCardIn: total(['UPI', 'CARD'], 'IN').toString(),
        bankIn: total(['BANK'], 'IN').toString(),
        bankOut: total(['BANK', 'UPI', 'CARD'], 'OUT').toString(),
        chequesWaiting: cheques,
      },
      checks: { handovers, recalls, trays, traysWeighed: counted.length, stillOut, openAlerts: urgentCount((await workList(user.role === 'OWNER' || user.role === 'MANAGER')).items) },
      history: history.map((h) => ({
        date: h.date.toISOString().slice(0, 10),
        state: h.state,
        countedPaise: text(h.countedPaise),
        differencePaise: text(h.differencePaise),
        reason: h.reason ?? h.openingReason,
        closedBy: name(h.closedById),
        reopened: Array.isArray(safeJson(h.details).reopened) ? safeJson(h.details).reopened.length : 0,
      })),
    },
  });
}

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    const body = await req.json();
    const actor = { id: user.id, name: user.name, role: user.role };
    const reason = String(body.reason ?? '');
    const counted = body.countedPaise === null || body.countedPaise === undefined || body.countedPaise === '' ? null : BigInt(body.countedPaise);
    if (counted !== null && counted < 0n) throw new DayError('A count cannot be negative');

    if (body.action === 'OPEN') {
      if (counted === null) throw new DayError('Count the drawer, or choose that it matches');
      await db.$transaction((tx) => openDay(tx, { actor, countedPaise: counted, reason, counts: body.counts ?? null }));
      return NextResponse.json({ ok: true, message: 'Day opened' });
    }
    if (body.action === 'REOPEN') {
      await db.$transaction((tx) => reopenDay(tx, { actor, date: String(body.date), reason }));
      return NextResponse.json({ ok: true, message: `${body.date} is open again` });
    }
    if (body.action !== 'CLOSE') throw new DayError('Unknown action');

    const date = String(body.date || todayInIndia()).slice(0, 10);
    // A shortage or surplus is approved with a PIN, by someone who may approve it
    if (counted !== null && !body.skipCount && counted !== (await cashInHandPaise(db, date))) {
      const pin = await PinGate.authorize({ currentUser: user as any, requiredTier: 'MANAGER', pin: body.pin });
      if (!pin.authorized) throw new DayError(pin.error || 'A manager or owner PIN is needed to close with a difference', 403);
    }
    await db.$transaction((tx) =>
      closeDay(tx, { actor, date, countedPaise: counted, reason, counts: body.counts ?? null, checks: body.checks ?? {}, skipCount: Boolean(body.skipCount) }),
    );
    return NextResponse.json({ ok: true, message: `${date} closed` });
  } catch (error) {
    if (error instanceof DayError) return NextResponse.json({ ok: false, error: error.message }, { status: error.status });
    console.error('Day open/close error:', error);
    return NextResponse.json({ ok: false, error: 'Could not save. Nothing was changed.' }, { status: 500 });
  }
}

export const POST = guard('CASH_ENTRY', handlePOST, { once: true });
