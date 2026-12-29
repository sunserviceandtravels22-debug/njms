// Implements: FR-RPT-03 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §5
// Stock added, sold and costed: the sales list, the statement and the books must agree.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const enabled = process.env.NJMS_TEST_DB === '1' && /@(127\.0\.0\.1|localhost)[:/]/.test(process.env.DATABASE_URL ?? '');

const who = vi.hoisted(() => ({ user: null as any }));
vi.mock('@/server/auth', async (orig) => ({ ...(await orig<any>()), getSessionUser: async () => who.user }));

const call = async (handler: any, body?: unknown, url = 'http://localhost/x') => {
  const request = new NextRequest(url, body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body), headers: { 'Idempotency-Key': crypto.randomUUID() } });
  const res = await handler(request, { params: {} });
  return { status: res.status as number, json: await res.json() };
};

describe.skipIf(!enabled)('profit', () => {
  let db: typeof import('@/server/db').db;
  let customerId = '';

  beforeAll(async () => {
    ({ db } = await import('@/server/db'));
    who.user = await db.user.create({ data: { name: 'Owner', username: `p_${Date.now()}`, passwordHash: 'x', role: 'OWNER' } });
    customerId = (await db.customer.create({ data: { name: 'Profit Buyer', phone: `8${String(Date.now()).slice(-9)}`, city: 'Test', relationType: 'FATHER', createdById: who.user.id } })).id;
  });

  it('works out the same profit on every screen, and counts a cost entered later', async () => {
    await db.saleItem.deleteMany();
    await db.sale.deleteMany();
    await db.glLine.deleteMany();
    await db.glJournal.deleteMany();
    await db.payment.deleteMany();
    const { POST: add } = await import('@/app/api/v1/inventory/route');
    const make = async (name: string, costRupees?: number) =>
      (await call(add, { name, category: 'Ring', metal: 'GOLD', purityPpt: 916, grossWeightGrams: 10, netWeightGrams: 10, quantity: 1, costRupees })).json.data;
    const { POST: sell } = await import('@/app/api/v1/sales/pos/route');
    const bill = async (item: any) =>
      call(sell, {
        customerId,
        items: [{ inventoryItemId: item.id, name: item.name, metal: 'GOLD', purityPpt: 916, grossWeightMg: 10_000, ratePaisePerGram: '700000', makingType: 'FLAT', makingValuePaise: '0', piecesSold: 1 }],
        gstMode: 'EXEMPT',
        cashPaise: '7000000',
      });
    expect((await bill(await make('Costed', 50_000))).json.ok).toBe(true);
    expect((await bill(await make('Uncosted'))).json.ok).toBe(true);

    const { GET: profit, POST: enter } = await import('@/app/api/v1/reports/profit/route');
    const read = async () => (await call(profit)).json.data;
    let s = await read();
    const known = Number(s.netPaise);
    expect([s.unknownBills, s.missingCount]).toEqual([1, 1]);
    const { readBills, salesTotals } = await import('@/server/services/salesView');
    const totals = salesTotals(await readBills({}, 'OWNER'), 'OWNER');
    expect(totals.profitRupees! * 100).toBe(Number(s.grossPaise));

    expect((await call(enter, { saleItemId: s.missing[0].saleItemId, costRupees: '60000' })).json.ok).toBe(true);
    s = await read();
    expect(s.unknownBills).toBe(0);
    // The second sale sold for the same as the first and cost 10,000 more
    expect(Number(s.netPaise)).toBe(known + Number(s.salesPaise) / 2 - 6_000_000);
    const { GET: summary } = await import('@/app/api/v1/reports/pl-statement/route');
    expect((await call(summary)).json.data.netProfitPaise).toBe(s.netPaise);
    // Cost of goods in the books equals the cost on the statement
    const cogs = await db.glLine.aggregate({ where: { account: { code: '4003' } }, _sum: { debitPaise: true, creditPaise: true } });
    expect(Number((cogs._sum.debitPaise ?? 0n) - (cogs._sum.creditPaise ?? 0n))).toBe(Number(s.costPaise));
  });

  it('keeps profit from a staff login', async () => {
    const owner = who.user;
    who.user = { ...owner, role: 'STAFF' };
    const { GET: profit } = await import('@/app/api/v1/reports/profit/route');
    const { GET: summary } = await import('@/app/api/v1/reports/pl-statement/route');
    const { GET: log } = await import('@/app/api/v1/audit-log/route');
    expect([(await call(profit)).status, (await call(summary)).status, (await call(log)).status]).toEqual([403, 403, 403]);
    who.user = owner;
  });
});
