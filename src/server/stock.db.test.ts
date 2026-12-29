// Implements: FR-INV-02, FR-INV-14 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §7, §8
// Stock coming in, the accounts, and tray weighing, on a throwaway database. Synthetic data only.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const enabled = process.env.NJMS_TEST_DB === '1' && /@(127\.0\.0\.1|localhost)[:/]/.test(process.env.DATABASE_URL ?? '');

const who = vi.hoisted(() => ({ user: null as any }));
vi.mock('@/server/auth', async (orig) => ({ ...(await orig<any>()), getSessionUser: async () => who.user }));

const call = async (handler: any, body?: unknown, params?: Record<string, string>) => {
  const request = new NextRequest(
    'http://localhost/x',
    body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body), headers: { 'Idempotency-Key': crypto.randomUUID() } },
  );
  const res = await handler(request, { params });
  return { status: res.status as number, json: await res.json() };
};

describe.skipIf(!enabled)('stock intake and trays', () => {
  let db: typeof import('@/server/db').db;
  const category = `Tray test ${Date.now()}`;

  const books = async () => {
    const lines = await db.glLine.findMany({ include: { account: true } });
    const out: Record<string, number> = {};
    for (const l of lines) out[l.account.code] = (out[l.account.code] ?? 0) + Number(l.debitPaise - l.creditPaise) / 100;
    return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== 0));
  };
  const reset = async () => {
    await db.glLine.deleteMany();
    await db.glJournal.deleteMany();
    await db.payment.deleteMany();
  };
  const addMany = async (items: object[], extra: object = {}) => {
    const { POST } = await import('@/app/api/v1/inventory/bulk-ingestion/route');
    return call(POST, { source: 'PAID', mode: 'CASH', items, ...extra });
  };
  const ring = (grossGrams: number, costRupees?: number, over: object = {}) => ({ category, metal: 'GOLD', purityPpt: 916, grossGrams, costRupees, ...over });

  beforeAll(async () => {
    ({ db } = await import('@/server/db'));
    who.user = await db.user.create({ data: { name: 'Owner', username: `s_${Date.now()}`, passwordHash: 'x', role: 'OWNER' } });
  });

  it('adds nothing when one row is wrong, and names the row', async () => {
    await reset();
    const before = await db.inventoryItem.count();
    const r = await addMany([ring(5, 100), ring(0), ring(5, 100, { huid: 'AAA111' }), ring(5, 100, { huid: 'AAA111' })]);
    expect(r.status).toBe(400);
    expect(r.json.rowErrors.map((e: any) => e.row).sort()).toEqual([1, 3]);
    expect(await db.inventoryItem.count()).toBe(before);
    expect(await books()).toEqual({});
  });

  it('puts the cost into the stock account and the money out of the drawer, and takes both back', async () => {
    await reset();
    const r = await addMany([ring(5, 30_000), ring(8, 50_000), ring(3)]);
    expect(r.json.ok).toBe(true);
    expect(await books()).toEqual({ '1003': 80_000, '1001': -80_000 });
    const items = await db.inventoryItem.findMany({ where: { id: { in: r.json.data.items.map((i: any) => i.id) } } });
    expect(new Set(items.map((i) => i.tagNo)).size).toBe(3);
    const { POST: undo } = await import('@/app/api/v1/inventory/bulk-ingestion/undo/route');
    expect((await call(undo, { batchId: r.json.data.batchId })).json.ok).toBe(true);
    expect(await books()).toEqual({});
    const cash = await db.payment.findMany();
    expect(cash.reduce((n, p) => n + (p.direction === 'IN' ? 1 : -1) * Number(p.amountPaise), 0)).toBe(0);
  });

  it('weighs a tray, finds the shortfall and removes a missing piece', async () => {
    await reset();
    const added = (await addMany([ring(5, 30_000), ring(8, 50_000)], { source: 'OPENING' })).json.data.items;
    const { POST: saveTray, GET: trays } = await import('@/app/api/v1/trays/route');
    const trayId = (await call(saveTray, { name: 'Rings', metal: 'GOLD', categories: [category], tareGrams: 100 })).json.data.id;
    const { POST: count } = await import('@/app/api/v1/trays/count/route');
    const short = await call(count, { trayId, scaleGrams: 108 });
    expect(short.json.data).toEqual({ differenceMg: -5000, verdict: 'SHORT' });
    const state = (await call(trays)).json.data.trays.find((t: any) => t.id === trayId);
    expect(state.suspects).toEqual([added[0].id]);
    expect((await call(count, { action: 'MISSING', itemId: added[0].id, reason: 'not found' })).json.ok).toBe(true);
    expect((await db.inventoryItem.findUniqueOrThrow({ where: { id: added[0].id } })).status).toBe('LOST');
    expect(await books()).toEqual({ '1003': 50_000, '2501': -80_000, '4002': 30_000 });
    expect((await call(count, { trayId, scaleGrams: 108 })).json.data.verdict).toBe('MATCHES');
  });
});
