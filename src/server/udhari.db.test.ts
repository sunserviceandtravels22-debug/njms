// Implements: FR-CRD-04 | Doc: docs/plans/2026-12-29-part8-udhari-khata.md §2
// Each fault found by trying udhari entries, on a throwaway database. Synthetic data only.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const enabled = process.env.NJMS_TEST_DB === '1' && /@(127\.0\.0\.1|localhost)[:/]/.test(process.env.DATABASE_URL ?? '');

const who = vi.hoisted(() => ({ user: null as any }));
vi.mock('@/server/auth', async (orig) => ({ ...(await orig<any>()), getSessionUser: async () => who.user }));
vi.mock('@/server/auth/pinGate', () => ({ PinGate: { authorize: async () => ({ authorized: true }) } }));

const call = async (handler: any, body?: unknown, params?: Record<string, string>) => {
  const request = new NextRequest(
    'http://localhost/x',
    body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body), headers: { 'Idempotency-Key': crypto.randomUUID() } },
  );
  const res = await handler(request, { params });
  return { status: res.status as number, json: await res.json() };
};
const day = (offset: number) => new Date(Date.now() + 5.5 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10);

describe.skipIf(!enabled)('udhari entries', () => {
  let db: typeof import('@/server/db').db;
  let owner: any;
  let customerId = '';

  const books = async () => {
    const lines = await db.glLine.findMany({ include: { account: true } });
    const out: Record<string, number> = {};
    for (const l of lines) out[l.account.code] = (out[l.account.code] ?? 0) + Number(l.debitPaise - l.creditPaise) / 100;
    return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== 0));
  };
  const reset = async () => {
    await db.creditPayment.deleteMany();
    await db.customerCredit.deleteMany();
    await db.glLine.deleteMany();
    await db.glJournal.deleteMany();
    await db.payment.deleteMany();
    who.user = owner;
  };
  const lend = async (rupees: number, extra: Record<string, unknown> = {}) => {
    const { POST } = await import('@/app/api/v1/credit/promissory/route');
    return call(POST, { customerId, principalRupees: rupees, promiseDate: day(30), source: 'CASH_GIVEN', ...extra });
  };
  /** An account 130 days old, 2% a month from the sale date: interest is running. */
  const overdue = async () =>
    (await lend(10_000, { agreementDate: day(-150), promiseDate: day(-120), chargeInterestIfOverdue: true, ratePerMonthPct: 2 })).json.data.id as string;
  const pay = async (id: string, body: Record<string, unknown>) => {
    const { POST } = await import('@/app/api/v1/credit/[id]/part-payment/route');
    return call(POST, body, { id });
  };
  const reverse = async (id: string, paymentId: string) => {
    const { POST } = await import('@/app/api/v1/credit/[id]/payments/[paymentId]/reverse/route');
    return call(POST, { reason: 'typed wrong' }, { id, paymentId });
  };
  const cheque = async (id: string, paymentId: string, status: string) => {
    const { POST } = await import('@/app/api/v1/credit/[id]/payments/[paymentId]/cheque/route');
    return call(POST, { status }, { id, paymentId });
  };
  const account = (id: string) => db.customerCredit.findUniqueOrThrow({ where: { id }, include: { payments: true } });
  const due = async (id: string) => {
    const { udhariDue } = await import('@/server/services/udhariDue');
    return Number(udhariDue(await account(id), day(0)).totalPaise) / 100;
  };

  beforeAll(async () => {
    ({ db } = await import('@/server/db'));
    owner = await db.user.create({ data: { name: 'Owner', username: `u_${Date.now()}`, passwordHash: 'x', role: 'OWNER' } });
    who.user = owner;
    customerId = (await db.customer.create({ data: { name: 'Udhari Buyer', phone: `9${String(Date.now()).slice(-9)}`, city: 'Test', relationType: 'FATHER', createdById: owner.id, creditLimitPaise: 2_000_000n } })).id;
  });

  it('keeps money above the dues as advance, not as interest income', async () => {
    await reset();
    const id = (await lend(10_000)).json.data.id;
    const r = await pay(id, { amountRupees: 15_000 });
    expect(r.json.message).toContain('₹5,000 is kept as advance');
    expect(await books()).toEqual({ '1001': 5_000, '2007': -5_000 });
    expect((await account(id)).status).toBe('CLOSED');
  });

  it('refuses interest that is not due, and dates that cannot be right', async () => {
    await reset();
    const id = (await lend(10_000)).json.data.id;
    expect((await pay(id, { amountRupees: 100, allocationOrder: 'INTEREST_ONLY' })).json.error).toContain('No interest is due');
    expect((await pay(id, { amountRupees: 100, paymentDate: day(-10) })).json.error).toContain('cannot be before');
    expect((await pay(id, { amountRupees: 100, paymentDate: day(10) })).json.error).toContain('future');
    expect((await lend(100, { promiseDate: day(-5) })).json.error).toContain('cannot be before');
    expect((await lend(100, { gracePeriodDays: 0 })).json.data.gracePeriodDays).toBe(0);
    expect((await lend(900_000)).json.warning).toContain('above the limit');
  });

  it('takes a cheque, and puts the dues back when it bounces', async () => {
    await reset();
    const id = (await lend(10_000)).json.data.id;
    expect((await pay(id, { amountRupees: 4_000, paymentMode: 'CHEQUE' })).json.error).toContain('cheque number');
    const r = await pay(id, { amountRupees: 4_000, paymentMode: 'CHEQUE', chequeNo: '000123' });
    expect(r.json.ok).toBe(true);
    expect(await books()).toEqual({ '1001': -10_000, '1002': 4_000, '1005': 6_000 });
    const paymentId = r.json.data.creditPayment.id;
    expect((await cheque(id, paymentId, 'BOUNCED')).json.ok).toBe(true);
    expect(await books()).toEqual({ '1001': -10_000, '1005': 10_000 });
    expect(await due(id)).toBe(10_000);
    expect((await account(id)).status).toBe('OPEN');
    expect((await cheque(id, paymentId, 'CLEARED')).status).toBe(400);
  });

  it('lets only one of two payments made at the same moment see the old balance', async () => {
    await reset();
    const id = (await lend(10_000)).json.data.id;
    const both = await Promise.all([pay(id, { amountRupees: 10_000, notes: 'a' }), pay(id, { amountRupees: 10_000, notes: 'b' })]);
    expect(both.filter((r) => r.json.ok).length).toBe(1);
    expect((await account(id)).payments.length).toBe(1);
  });

  it('reverses a receipt exactly, once, and keeps it on record', async () => {
    await reset();
    const id = await overdue();
    const before = [await due(id), await books()];
    const r = await pay(id, { amountRupees: 3_000 });
    const paymentId = r.json.data.creditPayment.id;
    expect((await reverse(id, paymentId)).json.ok).toBe(true);
    expect([await due(id), await books()]).toEqual(before);
    expect((await account(id)).payments[0].reversalReason).toBe('typed wrong');
    expect((await reverse(id, paymentId)).json.error).toContain('already reversed');
  });

  it('does not waive interest by itself, and lets staff waive only a round-off', async () => {
    await reset();
    const id = await overdue();
    const interest = (await due(id)) - 10_000;
    expect(interest).toBeGreaterThan(10);
    who.user = { ...owner, role: 'STAFF' };
    const settle = await pay(id, { agreedPrincipalRupees: 10_000, agreedInterestRupees: 0 });
    expect(settle.json.ok).toBe(true);
    expect((await account(id)).status).toBe('PARTIAL');
    expect(await due(id)).toBe(interest);
    expect((await pay(id, { waivedInterestRupees: interest })).status).toBe(403);
    who.user = owner;
    expect((await pay(id, { waivedInterestRupees: interest })).json.ok).toBe(true);
    expect((await account(id)).status).toBe('CLOSED');
  });

  it('records money after a write-off as recovered, and stays written off', async () => {
    await reset();
    const id = (await lend(10_000)).json.data.id;
    const { POST } = await import('@/app/api/v1/credit/[id]/write-off/route');
    expect((await call(POST, { reason: 'left town', ownerPin: 'x' }, { id })).json.ok).toBe(true);
    expect((await pay(id, { amountRupees: 1_000 })).json.ok).toBe(true);
    const after = await account(id);
    expect([after.status, after.writtenOffPaise]).toEqual(['WRITTEN_OFF', 1_000_000n]);
    expect(await books()).toEqual({ '1001': -9_000, '4002': 9_000 });
    expect(await due(id)).toBe(0);
  });

  it('keeps old terms for old days, and only the owner changes them', async () => {
    await reset();
    const id = await overdue();
    await db.customerCredit.update({ where: { id }, data: { createdAt: new Date(Date.now() - 150 * 86_400_000) } });
    const before = await due(id);
    const { PATCH } = await import('@/app/api/v1/credit/[id]/route');
    who.user = { ...owner, role: 'STAFF' };
    expect((await call(PATCH, { ratePerMonthPct: 10 }, { id })).status).toBe(403);
    who.user = owner;
    expect((await call(PATCH, { compoundingMode: 'ANYTHING' }, { id })).status).toBe(400);
    expect((await call(PATCH, { ratePerMonthPct: 10 }, { id })).json.ok).toBe(true);
    expect(await due(id)).toBe(before);
    expect(JSON.parse((await account(id)).termsHistory!)[0]).toMatchObject({ until: day(0), ratePerMonthPct: 2 });
  });

  it('shows each customer the total of their open accounts', async () => {
    await reset();
    await lend(10_000);
    await lend(2_500);
    const { GET } = await import('@/app/api/v1/credit/route');
    const list = await call(GET);
    expect(list.json.data.find((c: any) => c.id === customerId).outstandingRupees).toBe(12_500);
  });
});
