// Implements: FR-GIR-07, FR-GIR-11, FR-GIR-12 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §0
// Girvi money and hand-over on a throwaway database. Made-up records only.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const enabled = process.env.NJMS_TEST_DB === '1' && /@(127\.0\.0\.1|localhost)[:/]/.test(process.env.DATABASE_URL ?? '');

const who = vi.hoisted(() => ({ user: null as any }));
vi.mock('@/server/auth', async (orig) => ({ ...(await orig<any>()), getSessionUser: async () => who.user }));
vi.mock('@/server/auth/pinGate', () => ({ PinGate: { authorize: async () => ({ authorized: true }) } }));

const call = async (handler: any, body?: unknown, params?: Record<string, string>, query = '') => {
  const request = new NextRequest(
    `http://localhost/x${query}`,
    body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body), headers: { 'Idempotency-Key': crypto.randomUUID() } },
  );
  const res = await handler(request, { params });
  return { status: res.status as number, ...(await res.json()) };
};
const ago = (n: number) => new Date(Date.now() + 5.5 * 3_600_000 - n * 86_400_000).toISOString().slice(0, 10);

describe.skipIf(!enabled)('girvi money and hand-over', () => {
  let db: typeof import('@/server/db').db;
  let customerId = '';

  const open = async (rupees = 40_000, days = 180) => {
    const { POST } = await import('@/app/api/v1/girvi/route');
    const r = await call(POST, {
      customerId,
      principalRupees: rupees,
      interestRatePerMonthPct: 2,
      aboveRoomReason: 'test',
      interestMode: 'SIMPLE',
      loanDate: ago(days),
      items: [{ ornamentType: 'Chain', metal: 'GOLD', purity: '22K', grossWeightGrams: 10 }],
    });
    expect(r.ok, r.error).toBe(true);
    return r.data.id as string;
  };
  const detail = async (id: string) => (await call((await import('@/app/api/v1/girvi/[id]/route')).GET, undefined, { id })).data;
  const pay = async (id: string, principal: number, interest: number) =>
    call((await import('@/app/api/v1/girvi/[id]/part-payment/route')).POST, { principalPaidRupees: principal, interestPaidRupees: interest }, { id });
  const reverse = async (id: string, receiptNo: string) =>
    call((await import('@/app/api/v1/girvi/[id]/receipts/route')).POST, { receiptNo, reason: 'typed wrongly' }, { id });
  const balance = async (code: string, refId: string) => {
    const lines = await db.glLine.findMany({ where: { account: { code }, journal: { refId } } });
    return Number(lines.reduce((n, l) => n + l.debitPaise - l.creditPaise, 0n)) / 100;
  };

  beforeAll(async () => {
    ({ db } = await import('@/server/db'));
    who.user = await db.user.create({ data: { name: 'Owner', username: `g_${Date.now()}`, passwordHash: 'x', role: 'OWNER' } });
    customerId = (await db.customer.create({ data: { name: 'Girvi Test', phone: '9000000011', city: 'Test', relationType: 'FATHER', createdById: who.user.id } })).id;
    await db.dailyRate.deleteMany();
    await db.dailyRate.create({ data: { date: new Date(ago(0)), metal: 'GOLD', purityPpt: 999, ratePaisePerGram: 700000n, updatedById: who.user.id } });
  });

  it('measures leverage on principal and interest together', async () => {
    const id = await open(50_000, 500);
    const d = await detail(id);
    expect(d.position.leveragePct).toBeGreaterThan(d.position.lentPct);
    expect(d.position.dueRupees).toBeCloseTo(d.totalPayableRupees, 0);
    const list = (await call((await import('@/app/api/v1/girvi/route')).GET, undefined, undefined, '?limit=100')).data;
    expect(list.find((l: any) => l.id === id).ltvPct).toBe(d.position.leveragePct);
  });

  it('shows a loan past its date under Overdue without anyone marking it', async () => {
    const id = await open(1000, 30);
    await db.girviLoan.update({ where: { id }, data: { dueDate: new Date(ago(3)) } });
    const overdue = (await call((await import('@/app/api/v1/girvi/route')).GET, undefined, undefined, '?status=OVERDUE&limit=100')).data;
    expect(overdue.map((l: any) => l.id)).toContain(id);
  });

  it('will not release the ornaments of a loan that is not paid off', async () => {
    const id = await open();
    const queue = await call((await import('@/app/api/v1/girvi/delivery-queue/route')).POST, { loanId: id, newState: 'SETTLED' });
    const ticket = await call((await import('@/app/api/v1/girvi/[id]/handover/route')).POST, { action: 'DELIVER_TO_CUSTOMER' }, { id });
    expect([queue.status, ticket.status]).toEqual([409, 409]);
    expect(await db.girviItem.count({ where: { girviLoanId: id, isReleased: false } })).toBe(1);
  });

  it('numbers each receipt and puts everything back when one is reversed', async () => {
    const id = await open();
    const loanNo = (await detail(id)).loanNo;
    const first = await pay(id, 10_000, 4000);
    expect(first.data.receiptNo).toMatch(/^GR-\d{6}-\d{4}$/);
    expect((await detail(id)).principalRupees).toBe(30_000);

    expect((await reverse(id, first.data.receiptNo)).ok).toBe(true);
    const after = await detail(id);
    expect([after.principalRupees, after.status, after.receipts[0].reversed]).toEqual([40_000, 'ACTIVE', true]);
    expect(await balance('1006', loanNo)).toBe(40_000);
    const tranche = await db.girviTranche.findFirstOrThrow({ where: { girviId: id } });
    expect([Number(tranche.principalOpenPaise), tranche.status]).toEqual([4_000_000, 'OPEN']);
    expect((await reverse(id, first.data.receiptNo)).error).toContain('already');
  });

  it('can undo a redemption until the ornaments are handed back', async () => {
    const id = await open();
    const redeem = await call((await import('@/app/api/v1/girvi/[id]/redeem/route')).POST, { paymentMode: 'CASH' }, { id });
    expect(redeem.ok, redeem.error).toBe(true);
    const d = await detail(id);
    expect([d.status, d.handoverState]).toEqual(['REDEEMED', 'PAID_AWAITING_RELEASE']);
    expect((await db.girviItem.findFirstOrThrow({ where: { girviLoanId: id } })).isReleased).toBe(false);

    expect((await reverse(id, redeem.data.receiptNo)).ok).toBe(true);
    const back = await detail(id);
    expect([back.status, back.principalRupees]).toEqual(['ACTIVE', 40_000]);

    const again = await call((await import('@/app/api/v1/girvi/[id]/redeem/route')).POST, { paymentMode: 'CASH' }, { id });
    const handover = await import('@/app/api/v1/girvi/[id]/handover/route');
    expect((await call(handover.POST, { action: 'DELIVER_TO_CUSTOMER' }, { id })).ok).toBe(true);
    expect((await reverse(id, again.data.receiptNo)).error).toContain('handed back');
  });
  it('answers whether a customer can be lent more, girvi and udhari together', async () => {
    const person = await db.customer.create({ data: { name: 'Room Test', phone: '9000000015', city: 'Test', relationType: 'FATHER', createdById: who.user.id } });
    const { POST } = await import('@/app/api/v1/girvi/route');
    const body = {
      customerId: person.id,
      principalRupees: 20_000,
      interestRatePerMonthPct: 2,
      interestMode: 'SIMPLE',
      items: [{ ornamentType: 'Har', metal: 'GOLD', purity: '22K', grossWeightGrams: 10 }],
    };
    expect((await call(POST, body)).ok).toBe(true);

    const position = await import('@/app/api/v1/customers/[id]/position/route');
    const at = async () => (await call(position.GET, undefined, { id: person.id })).data;
    const before = await at();
    // the first month's interest is owed from the start; no ID on file
    expect([before.owedPaise, before.answer.kind]).toEqual([2_040_000, 'YES_AFTER']);
    expect(before.roomPaise).toBe(before.ceilingPaise - 2_040_000);

    const above = { ...body, principalRupees: 90_000, items: [{ ornamentType: 'Ring', metal: 'GOLD', purity: '22K', grossWeightGrams: 2 }] };
    expect((await call(POST, above)).code).toBe('ABOVE_ROOM');
    expect((await call(POST, { ...above, aboveRoomReason: 'old customer' })).ok).toBe(true);
    const after = await at();
    expect([after.answer.kind, after.tickets.length]).toEqual(['OVER', 2]);
  });

  const ticket = (extra: Record<string, unknown> = {}) => ({
    customerId,
    principalRupees: 1000,
    aboveRoomReason: 'test',
    interestRatePerMonthPct: 2,
    interestMode: 'SIMPLE',
    items: [{ ornamentType: 'Ring', metal: 'GOLD', purity: '22K', grossWeightGrams: 3 }],
    ...extra,
  });
  const create = async (extra: Record<string, unknown> = {}) => call((await import('@/app/api/v1/girvi/route')).POST, ticket(extra));
  const cashRows = (loanNo: string) => db.payment.findMany({ where: { refId: loanNo, mode: 'CASH' } });

  it('records an old ticket without money leaving, keeps zero interest zero, and takes interest and a charge', async () => {
    const old = await create({ openingRecord: true, interestRatePerMonthPct: 0, loanDate: ago(400) });
    expect(old.ok, old.error).toBe(true);
    const oldLoan = await db.girviLoan.findUniqueOrThrow({ where: { id: old.data.id } });
    expect(await cashRows(oldLoan.loanNo)).toHaveLength(0);
    expect(Number(oldLoan.interestRatePerMonthPct)).toBe(0);
    expect(await balance('2501', oldLoan.loanNo)).toBe(-1000);

    const paidNow = await create({ interestNowRupees: 40, chargeRupees: 25 });
    expect(paidNow.ok, paidNow.error).toBe(true);
    const rows = await cashRows((await db.girviLoan.findUniqueOrThrow({ where: { id: paidNow.data.id } })).loanNo);
    expect(rows.map((r) => [r.direction, Number(r.amountPaise) / 100]).sort()).toEqual([['IN', 25], ['IN', 40], ['OUT', 1000]]);
  });

  it('refuses the same HUID or seal twice', async () => {
    const piece = { items: [{ ornamentType: 'Kada', metal: 'GOLD', purity: '22K', grossWeightGrams: 8, huid: 'AB12CD' }], packetSealNo: 'S-77' };
    expect((await create(piece)).ok).toBe(true);
    expect((await create(piece)).error).toContain('HUID AB12CD');
    expect((await create({ packetSealNo: 'S-77' })).error).toContain('Seal S-77');
  });

  it('cancels a wrong ticket, giving back the money and the books', async () => {
    const made = await create({ chargeRupees: 10 });
    const loanNo = (await db.girviLoan.findUniqueOrThrow({ where: { id: made.data.id } })).loanNo;
    const cancel = (await import('@/app/api/v1/girvi/[id]/cancel/route')).POST;
    expect((await call(cancel, { reason: '' }, { id: made.data.id })).status).toBe(400);
    const done = await call(cancel, { reason: 'wrong customer' }, { id: made.data.id });
    expect(done.ok, done.error).toBe(true);
    expect((await detail(made.data.id)).status).toBe('CANCELLED');
    const net = (await cashRows(loanNo)).reduce((n, p) => n + (p.direction === 'IN' ? 1 : -1) * Number(p.amountPaise), 0);
    expect([net, await balance('1006', loanNo), await balance('1001', loanNo)]).toEqual([0, 0, 0]);
  });

  it('lists by ticket, customer, ornament and money, with totals over everything filtered', async () => {
    const board = (await import('@/app/api/v1/girvi/board/route')).GET;
    const get = async (query: string) => (await call(board, undefined, undefined, query)).data;
    const tickets = await get('?tab=tickets&search=girvi+test');
    expect(tickets.totals.tickets).toBe(tickets.total);
    const people = await get('?tab=customers&search=9000000011');
    expect(people.rows).toHaveLength(1);
    expect(people.rows[0].due).toBeGreaterThan(0);
    expect((await get('?tab=ornaments&search=kada')).rows[0].name).toBe('Kada');
    const money = await get('?tab=money');
    expect(money.totals.out).toBeGreaterThan(0);
    const d = await detail(tickets.rows.find((t: any) => t.open).id);
    expect([d.account.length > 0, d.working.length > 0]).toEqual([true, true]);
  });

});
