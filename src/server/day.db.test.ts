// Implements: FR-HOM-04 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §2
// Opening and closing days on a throwaway database. Synthetic data only.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const enabled = process.env.NJMS_TEST_DB === '1' && /@(127\.0\.0\.1|localhost)[:/]/.test(process.env.DATABASE_URL ?? '');

const who = vi.hoisted(() => ({ user: null as any }));
vi.mock('@/server/auth', async (orig) => ({ ...(await orig<any>()), getSessionUser: async () => who.user }));
vi.mock('@/server/auth/pinGate', () => ({ PinGate: { authorize: async () => ({ authorized: true }) } }));

const call = async (handler: any, body?: unknown) => {
  const request = new NextRequest(
    'http://localhost/x',
    body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body), headers: { 'Idempotency-Key': crypto.randomUUID() } },
  );
  const res = await handler(request, {});
  return { status: res.status as number, json: await res.json() };
};
const day = (offset: number) => new Date(Date.now() + 5.5 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10);

describe.skipIf(!enabled)('business day', () => {
  let db: typeof import('@/server/db').db;
  let owner: any;
  const checks = { stock: true, packets: true };

  const reset = async () => {
    await db.businessDay.deleteMany();
    await db.setting.deleteMany({ where: { key: { in: ['accounting.periodLocks', 'day.lockOnClose', 'day.differenceLimitRupees'] } } });
    await db.glLine.deleteMany();
    await db.glJournal.deleteMany();
    await db.payment.deleteMany();
    who.user = owner;
  };
  const route = async () => import('@/app/api/v1/day/route');
  const post = async (body: object) => call((await route()).POST, body);
  const get = async () => (await call((await route()).GET)).json.data;
  const cash = async (rupees: number, extra: object = {}) => {
    const { POST } = await import('@/app/api/v1/cash-txns/route');
    return call(POST, { direction: 'IN', mode: 'CASH', purpose: 'OTHER_INCOME', amountPaise: String(rupees * 100), confirmed: true, ...extra });
  };
  const close = (rupees: number | null, extra: object = {}) =>
    post({ action: 'CLOSE', countedPaise: rupees === null ? null : String(rupees * 100), checks, ...extra });

  beforeAll(async () => {
    ({ db } = await import('@/server/db'));
    owner = await db.user.create({ data: { name: 'Owner', username: `d_${Date.now()}`, passwordHash: 'x', role: 'OWNER' } });
  });

  it('will not close an uncounted drawer, or a difference with no reason', async () => {
    await reset();
    await cash(1000);
    expect((await close(null)).json.error).toContain('Count the drawer');
    expect((await close(900)).json.error).toContain('short');
    expect((await close(900, { reason: 'gave change', pin: '1' })).json.ok).toBe(true);
    const state = await get();
    expect([state.state, state.closed.differencePaise, state.expectedPaise]).toEqual(['CLOSED', '-10000', '90000']);
  });

  it('keeps taking money after closing and expects it at the next opening', async () => {
    await reset();
    await cash(1000);
    expect((await close(1000)).json.ok).toBe(true);
    expect((await cash(250)).json.ok).toBe(true);
    const state = await get();
    expect([state.closed.afterCount, state.closed.afterPaise]).toEqual([1, '25000']);
    expect((await close(1000)).json.error).toContain('already closed');
  });

  it('refuses money after closing when the owner asks for that', async () => {
    await reset();
    await db.setting.create({ data: { key: 'day.lockOnClose', value: true, updatedById: owner.id } });
    await cash(100);
    await close(100);
    expect((await cash(50)).json.error).toContain('closed');
  });

  it('closes a forgotten day without a count, seals it, and lets only the owner reopen', async () => {
    await reset();
    expect((await cash(500, { businessDate: day(-1) })).json.ok).toBe(true);
    expect((await get()).unclosed).toEqual([day(-1)]);
    who.user = { ...owner, role: 'STAFF' };
    expect((await post({ action: 'CLOSE', date: day(-1), skipCount: true, reason: 'forgot' })).status).toBe(403);
    who.user = owner;
    expect((await post({ action: 'CLOSE', date: day(-1), skipCount: true, reason: 'forgot' })).json.ok).toBe(true);
    expect((await get()).unclosed).toEqual([]);
    expect((await cash(10, { businessDate: day(-1) })).json.ok).toBe(false);
    expect((await post({ action: 'REOPEN', date: day(-1), reason: 'missed a bill' })).json.ok).toBe(true);
    expect((await cash(10, { businessDate: day(-1) })).json.ok).toBe(true);
  });

  it('opens once, and asks a manager-proof limit for a large difference', async () => {
    await reset();
    await cash(10_000);
    expect((await post({ action: 'OPEN', countedPaise: '1000000' })).json.ok).toBe(true);
    expect((await post({ action: 'OPEN', countedPaise: '1000000' })).json.error).toContain('already');
    who.user = { ...owner, role: 'MANAGER' };
    expect((await close(100, { reason: 'x', pin: '1' })).json.error).toContain('needs the owner');
    who.user = owner;
  });
});
