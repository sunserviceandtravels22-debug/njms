// Implements: FR-HOM-05, FR-PLT-08 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §10, §11
// The live work list and saved drafts on a throwaway database. Made-up records only.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const enabled = process.env.NJMS_TEST_DB === '1' && /@(127\.0\.0\.1|localhost)[:/]/.test(process.env.DATABASE_URL ?? '');

const who = vi.hoisted(() => ({ user: null as any }));
vi.mock('@/server/auth', async (orig) => ({ ...(await orig<any>()), getSessionUser: async () => who.user }));

const call = async (handler: any, body?: unknown, query = '', method = 'POST') => {
  const request = new NextRequest(
    `http://localhost/x${query}`,
    body === undefined ? (method === 'DELETE' ? { method } : undefined) : { method, body: JSON.stringify(body), headers: { 'Idempotency-Key': crypto.randomUUID() } },
  );
  const res = await handler(request, {});
  return { status: res.status as number, ...(await res.json()) };
};
const ago = (n: number) => new Date(Date.now() + 5.5 * 3_600_000 - n * 86_400_000).toISOString().slice(0, 10);

describe.skipIf(!enabled)('work list and drafts', () => {
  let db: typeof import('@/server/db').db;
  let owner: any;
  let creditId = '';

  beforeAll(async () => {
    ({ db } = await import('@/server/db'));
    owner = await db.user.create({ data: { name: 'Owner', username: `k_${Date.now()}`, passwordHash: 'x', role: 'OWNER' } });
    who.user = owner;
    const customer = await db.customer.create({ data: { name: 'Work Test', phone: '9000000017', city: 'Test', relationType: 'FATHER', createdById: owner.id } });
    creditId = (
      await db.customerCredit.create({
        data: { creditNo: `CR-W-${Date.now()}`, customerId: customer.id, principalPaise: 500_000n, outstandingPrincipalPaise: 500_000n, agreementDate: new Date(ago(40)), promiseDate: new Date(ago(10)), createdById: owner.id },
      })
    ).id;
  });

  const list = async (query = '') => (await call((await import('@/app/api/v1/work/route')).GET, undefined, `?q=work+test${query}`)).data;
  const act = async (body: Record<string, unknown>) => call((await import('@/app/api/v1/work/route')).POST, body);

  it('shows a late udhari with its next step, and lets it go once paid', async () => {
    const data = await list();
    const item = data.items.find((i: any) => i.key === `udhari-due:${creditId}`);
    expect([item.level, item.days, item.next]).toEqual(['TODAY', 10, 'Call and take a promise']);
    expect((await call((await import('@/app/api/v1/work/route')).GET, undefined, '?view=brief')).data.urgent).toBeGreaterThan(0);
  });

  it('hides a promised matter until the date, then keeps the history of the call', async () => {
    const key = `udhari-due:${creditId}`;
    expect((await act({ action: 'outcome', keys: [key], outcome: 'PROMISED', promiseDate: ago(-5) })).ok).toBe(true);
    expect((await list()).items.map((i: any) => i.key)).not.toContain(key);
    expect((await list('&view=later')).items.map((i: any) => i.key)).toContain(key);
    expect(await db.customerContactLog.count({ where: { callOutcome: 'PROMISED' } })).toBe(1);

    expect((await act({ action: 'reopen', keys: [key] })).ok).toBe(true);
    expect((await act({ action: 'dismiss', keys: [key] })).status).toBe(400);
    expect((await act({ action: 'dismiss', keys: [key], reason: 'family' })).ok).toBe(true);
    expect((await list('&view=dismissed')).items.map((i: any) => i.key)).toContain(key);

    await db.customerCredit.update({ where: { id: creditId }, data: { outstandingPrincipalPaise: 0n, paidPrincipalPaise: 500_000n, status: 'CLOSED' } });
    for (const view of ['open', 'later', 'dismissed']) expect((await list(`&view=${view}`)).items.map((i: any) => i.key)).not.toContain(key);
  });

  it('keeps vendor money from a staff login', async () => {
    who.user = await db.user.create({ data: { name: 'Staff', username: `ks_${Date.now()}`, passwordHash: 'x', role: 'STAFF' } });
    const data = (await call((await import('@/app/api/v1/work/route')).GET, undefined, '')).data;
    expect(data.rules.map((r: any) => r.rule)).not.toContain('vendor-due');
    expect(data.failed).toEqual([]);
    who.user = owner;
  });

  it('keeps a draft per login and forgets it when discarded', async () => {
    const drafts = await import('@/app/api/v1/drafts/route');
    const body = { formType: 'udhari-new', formKey: 'new', payload: '{"principal":"500"}' };
    expect((await call(drafts.PUT, body, '', 'PUT')).ok).toBe(true);
    expect((await call(drafts.GET, undefined, '')).data).toHaveLength(1);
    who.user = { ...owner, id: 'someone-else' };
    expect((await call(drafts.GET, undefined, '')).data).toHaveLength(0);
    who.user = owner;
    await call(drafts.DELETE, undefined, '?formType=udhari-new&formKey=new', 'DELETE');
    expect((await call(drafts.GET, undefined, '')).data).toHaveLength(0);
  });
});
