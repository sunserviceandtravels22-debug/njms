// Implements: FR-SRC-01, FR-ORD-06 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §8, §9
// One matching for customers, and order progress. Made-up records only.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const enabled = process.env.NJMS_TEST_DB === '1' && /@(127\.0\.0\.1|localhost)[:/]/.test(process.env.DATABASE_URL ?? '');

const who = vi.hoisted(() => ({ user: null as any }));
vi.mock('@/server/auth', async (orig) => ({ ...(await orig<any>()), getSessionUser: async () => who.user }));

const call = async (handler: any, body?: unknown, query = '', params?: Record<string, string>) => {
  const request = new NextRequest(`http://localhost/x${query}`, body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body), headers: { 'Idempotency-Key': crypto.randomUUID() } });
  const res = await handler(request, { params });
  return { status: res.status as number, ...(await res.json()) };
};
const ago = (n: number) => new Date(Date.now() + 5.5 * 3_600_000 - n * 86_400_000).toISOString().slice(0, 10);

describe.skipIf(!enabled)('search and order progress', () => {
  let db: typeof import('@/server/db').db;
  let customerId = '';

  beforeAll(async () => {
    ({ db } = await import('@/server/db'));
    who.user = await db.user.create({ data: { name: 'Owner', username: `q_${Date.now()}`, passwordHash: 'x', role: 'OWNER' } });
    customerId = (
      await db.customer.create({ data: { name: 'Zubeida Khatoon', nameHindi: 'ज़ुबैदा', phone: '9000000019', city: 'Test', locality: 'Purana Bazaar', relationName: 'Yusuf', relationType: 'FATHER', createdById: who.user.id } })
    ).id;
  });

  const ids = async (path: 'customers' | 'search', q: string) => {
    if (path === 'customers') return (await call((await import('@/app/api/v1/customers/route')).GET, undefined, `?search=${encodeURIComponent(q)}`)).data.map((c: any) => c.id);
    return (await call((await import('@/app/api/v1/search/route')).GET, undefined, `?q=${encodeURIComponent(q)}`)).data.customers.map((c: any) => c.id);
  };

  it('finds the same person in the header search and in a picker, however typed', async () => {
    for (const q of ['khatoon zubeida', 'ज़ुबैदा', 'yusuf purana', '+91 90000-00019', '00019']) {
      expect(await ids('customers', q), q).toContain(customerId);
      expect(await ids('search', q), q).toContain(customerId);
    }
  });

  it('offers the right spelling when nothing matches', async () => {
    const r = await call((await import('@/app/api/v1/search/route')).GET, undefined, '?q=zubieda');
    expect(r.data.didYouMean.map((c: any) => c.name)).toContain('Zubeida Khatoon');
  });

  it('takes a further advance once, moves the date only with a reason, and shows it late', async () => {
    const order = await db.customOrder.create({
      data: {
        orderNo: `ORD-Q-${Date.now()}`, customerId, ornamentTitle: 'Jhumka', category: 'JHUMKA', metal: 'GOLD', targetPurityPpt: 916,
        targetGrossWeightMg: 4000, minAcceptableWeightMg: 3800, maxAcceptableWeightMg: 4200, orderDate: new Date(ago(20)),
        customerPromiseDate: new Date(ago(1)), karigarTargetDate: new Date(ago(5)), advanceDepositPaise: 100_000n, createdById: who.user.id,
      } as any,
    });
    const progress = (await import('@/app/api/v1/orders/custom/[id]/progress/route')).POST;
    const board = (await import('@/app/api/v1/orders/board/route')).GET;
    const mine = async () => (await call(board, undefined, '?tab=todo')).data.find((o: any) => o.id === order.id);
    expect((await mine()).group).toBe('Late');

    expect((await call(progress, { advanceRupees: 500, paymentMode: 'CASH' }, '', { id: order.id })).ok).toBe(true);
    expect((await mine()).advance).toBe(1500);
    const lines = await db.glLine.findMany({ where: { account: { code: '2007' }, journal: { refId: order.orderNo } } });
    expect(lines.reduce((n, l) => n + l.creditPaise, 0n)).toBe(150_000n);

    expect((await call(progress, { promiseDate: ago(-10) }, '', { id: order.id })).status).toBe(400);
    expect((await call(progress, { promiseDate: ago(-10), reason: 'karigar is away' }, '', { id: order.id })).ok).toBe(true);
    expect((await mine()).group).toBe('Later');
    expect((await call(progress, { stage: 'DELIVERED' }, '', { id: order.id })).status).toBe(400);
  });
});
