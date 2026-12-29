// Implements: FR-HOM-02 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §4
// Dashboard figures and rate saving on a throwaway database. Synthetic data only.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const enabled = process.env.NJMS_TEST_DB === '1' && /@(127\.0\.0\.1|localhost)[:/]/.test(process.env.DATABASE_URL ?? '');

const who = vi.hoisted(() => ({ user: null as any }));
vi.mock('@/server/auth', async (orig) => ({ ...(await orig<any>()), getSessionUser: async () => who.user }));

const call = async (handler: any, url: string, body?: unknown) => {
  const request = new NextRequest(
    `http://localhost/x${url}`,
    body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body), headers: { 'Idempotency-Key': crypto.randomUUID() } },
  );
  const res = await handler(request, {});
  return { status: res.status as number, json: await res.json() };
};

describe.skipIf(!enabled)('dashboard', () => {
  let db: typeof import('@/server/db').db;
  let owner: any;
  const dash = async (tab: string) => call((await import('@/app/api/v1/dashboard/route')).GET, `?tab=${tab}`);

  beforeAll(async () => {
    ({ db } = await import('@/server/db'));
    owner = await db.user.create({ data: { name: 'Owner', username: `h_${Date.now()}`, passwordHash: 'x', role: 'OWNER' } });
    who.user = owner;
    await db.businessDay.deleteMany();
    await db.setting.deleteMany({ where: { key: 'accounting.periodLocks' } });
    await db.payment.deleteMany();
    await db.dailyRate.deleteMany();
  });

  it('does not count moving money between your own pots as money received', async () => {
    const { POST } = await import('@/app/api/v1/cash-txns/route');
    await call(POST, '', { direction: 'IN', mode: 'CASH', purpose: 'OTHER_INCOME', amountPaise: '50000', confirmed: true });
    const move = await call(POST, '', { move: { from: 'DRAWER', to: 'BANK' }, amountPaise: '20000', confirmed: true });
    expect(move.json.ok).toBe(true);
    const today = (await dash('today')).json.data;
    expect([today.cashPaise, today.digitalPaise]).toEqual(['50000', '0']);
    const money = (await dash('money')).json.data;
    expect([money.cashPaise, money.bankPaise]).toEqual(['30000', '20000']);
  });

  it('keeps money from staff and business figures from a manager', async () => {
    who.user = { ...owner, role: 'STAFF' };
    expect((await dash('money')).status).toBe(403);
    who.user = { ...owner, role: 'MANAGER' };
    expect((await dash('business')).status).toBe(403);
    expect((await dash('today')).json.data.profit).toBeNull();
    who.user = owner;
    expect((await dash('business')).json.data.months).toHaveLength(6);
  });

  it('moves the other purities with the 24K and silver rates', async () => {
    const { POST } = await import('@/app/api/v1/rates/route');
    const save = (gold: number, silver: number) =>
      call(POST, '', { rates: [{ metal: 'GOLD', purityPpt: 999, rateRupeesPerGram: gold }, { metal: 'SILVER', purityPpt: 999, rateRupeesPerGram: silver }] });
    expect((await save(1000, 100)).json.ok).toBe(true);
    expect((await save(2000, 200)).json.ok).toBe(true);
    const rows = await db.dailyRate.findMany();
    const of = (metal: string, purity: number) => Number(rows.find((r) => r.metal === metal && r.purityPpt === purity)?.ratePaisePerGram);
    expect([of('GOLD', 916), of('GOLD', 750), of('GOLD', 585), of('SILVER', 925)]).toEqual([183200, 150000, 117000, 18500]);
  });
});
