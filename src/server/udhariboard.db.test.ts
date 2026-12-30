// Implements: FR-CRD-09, FR-VGR-04 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §6, §7
// Udhari lists and collecting, and the vendor screens. Made-up records only.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const enabled = process.env.NJMS_TEST_DB === '1' && /@(127\.0\.0\.1|localhost)[:/]/.test(process.env.DATABASE_URL ?? '');

const who = vi.hoisted(() => ({ user: null as any }));
vi.mock('@/server/auth', async (orig) => ({ ...(await orig<any>()), getSessionUser: async () => who.user }));
vi.mock('@/server/auth/pinGate', () => ({ PinGate: { authorize: async () => ({ authorized: true }) } }));

const call = async (handler: any, body?: unknown, query = '', method = 'POST') => {
  const request = new NextRequest(
    `http://localhost/x${query}`,
    body === undefined ? undefined : { method, body: JSON.stringify(body), headers: { 'Idempotency-Key': crypto.randomUUID() } },
  );
  const res = await handler(request, {});
  return { status: res.status as number, ...(await res.json()) };
};
const ago = (n: number) => new Date(Date.now() + 5.5 * 3_600_000 - n * 86_400_000).toISOString().slice(0, 10);

describe.skipIf(!enabled)('udhari lists, collecting and vendors', () => {
  let db: typeof import('@/server/db').db;
  let customerId = '';

  const udhari = async (rupees: number, days: number) => {
    const { POST } = await import('@/app/api/v1/credit/promissory/route');
    const r = await call(POST, { customerId, principalRupees: rupees, promiseDate: ago(days), source: 'CASH_GIVEN', agreementDate: ago(days + 5) });
    expect(r.ok, r.error).toBe(true);
  };
  const board = async (query: string) => (await call((await import('@/app/api/v1/credit/board/route')).GET, undefined, query)).data;

  beforeAll(async () => {
    ({ db } = await import('@/server/db'));
    who.user = await db.user.create({ data: { name: 'Owner', username: `u_${Date.now()}`, passwordHash: 'x', role: 'OWNER' } });
    customerId = (await db.customer.create({ data: { name: 'Collect Test', phone: '9000000018', city: 'Test', locality: 'Sadar', relationType: 'FATHER', createdById: who.user.id } })).id;
    await udhari(1000, 10);
    await udhari(2000, 2);
  });

  it('lists what to collect, and a standing with its reason', async () => {
    const collect = await board('?tab=collect&search=collect+test');
    expect(collect.rows.map((r: any) => [r.rupees, r.daysLate])).toEqual([[1000, 10], [2000, 2]]);
    const people = await board('?tab=customers&search=sadar');
    expect([people.rows[0].standing, people.rows[0].reasons]).toEqual(['WATCH', ['10 days late']]);
  });

  it('takes one payment across several udhari, oldest first', async () => {
    const { POST } = await import('@/app/api/v1/credit/route');
    const { PATCH } = await import('@/app/api/v1/credit/collect/route');
    const r = await call(POST, { customerId, amountRupees: 1500, paymentMode: 'CASH' });
    expect(r.ok, r.error).toBe(true);
    expect(r.data.map((x: any) => x.rupees)).toEqual([1000, 500]);
    expect((await board('?tab=receipts&search=collect')).totalRupees).toBe(1500);

    const left = await db.customerCredit.findFirstOrThrow({ where: { customerId, status: { in: ['OPEN', 'PARTIAL'] } } });
    expect((await call(PATCH, { creditId: left.id, instalmentRupees: 500, everyDays: 1, start: ago(3) }, '', 'PATCH')).ok).toBe(true);
    const row = (await board('?tab=collect&search=collect+test')).rows[0];
    expect(row.instalment.missed).toBeGreaterThan(0);

    // A disputed entry is held back from a collection that does not name it
    await call(PATCH, { creditId: left.id, disputedNote: 'amount' }, '', 'PATCH');
    expect((await board('?tab=collect&search=collect+test')).rows).toHaveLength(0);
    expect((await call(POST, { customerId, amountRupees: 100 })).data).toEqual([]);
  });

  it('clears udhari out of a new girvi loan, leaving the drawer with only the difference', async () => {
    await db.customerCredit.updateMany({ where: { customerId }, data: { disputedNote: null } });
    const before = await db.payment.findMany({ where: { mode: 'CASH' } });
    const net = (rows: typeof before) => rows.reduce((n, p) => n + (p.direction === 'IN' ? 1 : -1) * Number(p.amountPaise), 0) / 100;
    const r = await call((await import('@/app/api/v1/girvi/route')).POST, {
      customerId,
      principalRupees: 4000,
      aboveRoomReason: 'test',
      setOffUdhariRupees: 1500,
      interestRatePerMonthPct: 2,
      items: [{ ornamentType: 'Chain', metal: 'GOLD', purity: '22K', grossWeightGrams: 5 }],
    });
    expect(r.ok, r.error).toBe(true);
    expect(net(before) - net(await db.payment.findMany({ where: { mode: 'CASH' } }))).toBe(2500);
    expect(await db.customerCredit.count({ where: { customerId, status: { in: ['OPEN', 'PARTIAL'] } } })).toBe(0);
  });

  it('shows each vendor’s account and each packet’s pay-off', async () => {
    const loan = await db.girviLoan.findFirstOrThrow({ where: { customerId } });
    const lot = await call((await import('@/app/api/v1/repledge/route')).POST, { vendorId: 'New Lender', principalRupees: 2000, rateBp: 100, selectedGirviIds: [loan.id], repledgeDate: ago(30) });
    expect(lot.ok, lot.error).toBe(true);
    expect(await db.tradePartner.count({ where: { name: 'New Lender', partnerType: 'GIRVI_VENDOR' } })).toBe(1);

    const vendors = (await call((await import('@/app/api/v1/repledge/vendors/route')).GET)).data;
    const mine = vendors.find((v: any) => v.name === 'New Lender');
    expect([mine.lots, mine.principal, mine.interest > 0]).toEqual([1, 2000, true]);

    const packets = (await call((await import('@/app/api/v1/repledge/packets/route')).GET)).data;
    const packet = packets.find((p: any) => p.girviId === loan.id);
    expect(packet.payOffRupees).toBeCloseTo(mine.principal + mine.interest, 2);
    expect(packet.consent).toBe(true);
  });
});
