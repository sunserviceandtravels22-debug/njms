// Implements: FR-CSH-01, FR-CSH-03 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §9
// The cash book faults, on a throwaway database. Synthetic data only.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const enabled = process.env.NJMS_TEST_DB === '1' && /@(127\.0\.0\.1|localhost)[:/]/.test(process.env.DATABASE_URL ?? '');

const who = vi.hoisted(() => ({ user: null as any }));
vi.mock('@/server/auth', async (orig) => ({ ...(await orig<any>()), getSessionUser: async () => who.user }));

const call = async (handler: any, body?: unknown, params?: Record<string, string>, url = 'http://localhost/x') => {
  const request = new NextRequest(
    url,
    body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body), headers: { 'Idempotency-Key': crypto.randomUUID() } },
  );
  const res = await handler(request, { params });
  return { status: res.status as number, json: await res.json() };
};

describe.skipIf(!enabled)('cash book', () => {
  let db: typeof import('@/server/db').db;
  let owner: any;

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
  const add = async (body: Record<string, unknown>) => {
    const { POST } = await import('@/app/api/v1/cash-txns/route');
    return call(POST, { direction: 'IN', mode: 'CASH', amountPaise: '100000', ...body });
  };
  const book = async (query = '') => {
    const { GET } = await import('@/app/api/v1/cashbook/route');
    return (await call(GET, undefined, undefined, `http://localhost/x?${query}`)).json.data;
  };
  const pot = (data: any, name: string) => Number(data.pots.find((p: any) => p.pot === name)?.closingPaise ?? 0) / 100;
  const reconcile = async (body: Record<string, unknown>) => {
    const { POST } = await import('@/app/api/v1/cashbook/reconcile/route');
    return call(POST, body);
  };
  const cancel = async (id: string) => {
    const { POST } = await import('@/app/api/v1/cash-txns/[id]/cancel/route');
    return call(POST, { reason: 'typed wrong' }, { id });
  };

  beforeAll(async () => {
    ({ db } = await import('@/server/db'));
    owner = await db.user.create({ data: { name: 'Owner', username: `c_${Date.now()}`, passwordHash: 'x', role: 'OWNER' } });
    who.user = owner;
  });

  it("keeps the owner's money out of income", async () => {
    await reset();
    expect((await add({ purpose: 'OWNER_IN' })).json.ok).toBe(true);
    expect(await books()).toEqual({ '1001': 1000, '2501': -1000 });
  });

  it('totals every entry, however many', async () => {
    await reset();
    for (let i = 0; i < 60; i++) await add({ amountPaise: '100', note: `n${i}` , confirmed: true });
    const data = await book();
    expect(data.lines.length).toBe(50);
    expect(data.totals.count).toBe(60);
    expect(pot(data, 'DRAWER')).toBe(60);
    expect((await book('search=n59')).totals.count).toBe(1);
  });

  it('asks about a repeat and about an empty drawer, then saves', async () => {
    await reset();
    await add({ purpose: 'OTHER_INCOME' });
    const again = await add({ purpose: 'OTHER_INCOME' });
    expect([again.status, again.json.confirm]).toEqual([409, true]);
    expect((await add({ purpose: 'OTHER_INCOME', confirmed: true })).json.ok).toBe(true);
    const out = await add({ direction: 'OUT', purpose: 'EXPENSE', amountPaise: '900000' });
    expect(out.json.error).toContain('drawer');
  });

  it('counts a bank receipt once, and a UPI receipt once when it arrives', async () => {
    await reset();
    const bank = await add({ mode: 'BANK', purpose: 'OTHER_INCOME' });
    expect((await reconcile({ action: 'SETTLE', id: bank.json.data.id })).status).toBe(400);
    const upi = await add({ mode: 'UPI', purpose: 'OTHER_INCOME', amountPaise: '50000' });
    expect([pot(await book(), 'BANK'), pot(await book(), 'AWAITING')]).toEqual([1000, 500]);
    expect((await reconcile({ action: 'SETTLE', id: upi.json.data.id, chargeRupees: '10' })).json.ok).toBe(true);
    expect([pot(await book(), 'BANK'), pot(await book(), 'AWAITING')]).toEqual([1490, 0]);
    expect(await books()).toEqual({ '1002': 1490, '4006': 10, '3005': -1500 });
    expect((await cancel(upi.json.data.id)).json.ok).toBe(true);
    expect(pot(await book(), 'BANK')).toBe(1000);
    expect(await books()).toEqual({ '1002': 1000, '3005': -1000 });
  });

  it('takes a bounced cheque back out of the bank', async () => {
    await reset();
    const r = await add({ mode: 'CHEQUE', chequeNo: '55', purpose: 'OTHER_INCOME' });
    expect(pot(await book(), 'BANK')).toBe(1000);
    expect((await reconcile({ action: 'CHEQUE', id: r.json.data.id, status: 'BOUNCED' })).json.ok).toBe(true);
    expect(pot(await book(), 'BANK')).toBe(0);
    expect(await books()).toEqual({});
  });

  it('moves cash to the bank as one move, and reverses both sides together', async () => {
    await reset();
    await add({ purpose: 'OTHER_INCOME', amountPaise: '500000' });
    const move = await add({ move: { from: 'DRAWER', to: 'BANK' }, amountPaise: '200000' });
    expect([pot(await book(), 'DRAWER'), pot(await book(), 'BANK')]).toEqual([3000, 2000]);
    expect((await cancel(move.json.data.id)).json.ok).toBe(true);
    expect([pot(await book(), 'DRAWER'), pot(await book(), 'BANK')]).toEqual([5000, 0]);
    expect(await books()).toEqual({ '1001': 5000, '3005': -5000 });
  });

  it('keeps owner-only entries from staff', async () => {
    await reset();
    who.user = { ...owner, role: 'STAFF' };
    expect((await add({ purpose: 'OWNER_IN' })).status).toBe(403);
    who.user = owner;
  });
});
