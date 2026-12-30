// Implements: FR-REP-03, FR-REP-05 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §0, §6
// Vendor girvi money on a throwaway database. Made-up records only.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const enabled = process.env.NJMS_TEST_DB === '1' && /@(127\.0\.0\.1|localhost)[:/]/.test(process.env.DATABASE_URL ?? '');

const who = vi.hoisted(() => ({ user: null as any }));
vi.mock('@/server/auth', async (orig) => ({ ...(await orig<any>()), getSessionUser: async () => who.user }));
vi.mock('@/server/auth/pinGate', () => ({ PinGate: { authorize: async () => ({ authorized: true }) } }));

const call = async (handler: any, body?: unknown, params?: Record<string, string>, method = 'POST') => {
  const request = new NextRequest(
    'http://localhost/x',
    body === undefined ? undefined : { method, body: JSON.stringify(body), headers: { 'Idempotency-Key': crypto.randomUUID() } },
  );
  const res = await handler(request, { params });
  return { status: res.status as number, ...(await res.json()) };
};
const ago = (n: number) => new Date(Date.now() + 5.5 * 3_600_000 - n * 86_400_000).toISOString().slice(0, 10);

describe.skipIf(!enabled)('vendor girvi money', () => {
  let db: typeof import('@/server/db').db;
  let customerId = '';

  const openGirvi = async (rupees = 20_000) => {
    const { POST } = await import('@/app/api/v1/girvi/route');
    const r = await call(POST, {
      customerId,
      principalRupees: rupees,
      interestRatePerMonthPct: 2,
      aboveRoomReason: 'test',
      interestMode: 'SIMPLE',
      loanDate: ago(90),
      items: [{ ornamentType: 'Ring', metal: 'GOLD', purity: '22K', grossWeightGrams: 6 }],
    });
    expect(r.ok, r.error).toBe(true);
    return r.data.id as string;
  };
  const lot = async (girviIds: string[], rupees = 30_000) =>
    call((await import('@/app/api/v1/repledge/route')).POST, {
      vendorId: 'Made-up Financier',
      principalRupees: rupees,
      rateBp: 150,
      selectedGirviIds: girviIds,
      repledgeDate: ago(60),
    });
  const lotRow = (id: string) => db.repledgeLoan.findUniqueOrThrow({ where: { id }, include: { links: true } });
  const settle = async (id: string, principal: number, interest: number, more: Record<string, unknown> = {}) =>
    call(
      (await import('@/app/api/v1/repledge/[id]/settle/route')).POST,
      { principalPaidPaise: String(principal * 100), interestPaidPaise: String(interest * 100), ...more },
      { id },
    );
  const lotId = async (r: any) => {
    expect(r.ok, r.error).toBe(true);
    return (await db.repledgeLoan.findFirstOrThrow({ orderBy: { createdAt: 'desc' } })).id;
  };

  beforeAll(async () => {
    ({ db } = await import('@/server/db'));
    who.user = await db.user.create({ data: { name: 'Owner', username: `v_${Date.now()}`, passwordHash: 'x', role: 'OWNER' } });
    customerId = (await db.customer.create({ data: { name: 'Vendor Test', phone: '9000000012', city: 'Test', relationType: 'FATHER', createdById: who.user.id } })).id;
  });

  it('takes several girvi in one lot and refuses a closed one', async () => {
    const two = await lot([await openGirvi(), await openGirvi()]);
    expect((await lotRow(await lotId(two))).links).toHaveLength(2);

    const closed = await openGirvi();
    await db.girviLoan.update({ where: { id: closed }, data: { status: 'REDEEMED' } });
    expect((await lot([closed])).status).toBe(409);
  });

  it('does not close a lot while interest is unpaid', async () => {
    const id = await lotId(await lot([await openGirvi()]));
    expect((await settle(id, 30_000, 0)).ok).toBe(true);
    expect((await lotRow(id)).status).toBe('PARTIAL');

    const { vendorOwed } = await import('@/server/services/vendorInterest');
    const owed = await vendorOwed(db, await lotRow(id), ago(0));
    expect([Number(owed.principalPaise), owed.interestPaise > 0n]).toEqual([0, true]);
    expect((await settle(id, 0, Number(owed.interestPaise) / 100)).ok).toBe(true);
    expect((await lotRow(id)).status).toBe('CLOSED');
  });

  it('gives a packet back only against its share, unless the owner says why', async () => {
    const id = await lotId(await lot([await openGirvi(), await openGirvi()]));
    const linkId = (await lotRow(id)).links[0].id;
    const short = await settle(id, 1, 0, { linkId });
    expect(short.code).toBe('SHORT_PACKET');
    expect((await lotRow(id)).links.filter((l) => l.returnedOn)).toHaveLength(0);

    expect((await settle(id, 1, 0, { linkId, overrideReason: 'vendor agreed' })).ok).toBe(true);
    const after = await lotRow(id);
    expect([after.status, after.links.filter((l) => l.returnedOn).length]).toEqual(['PARTIAL', 1]);
  });

  it('counts a recall advance on the girvi, and gives it back on cancelling', async () => {
    const girviId = await openGirvi();
    const id = await lotId(await lot([girviId]));
    const linkId = (await lotRow(id)).links[0].id;
    const queue = await import('@/app/api/v1/repledge/waiting-queue/route');
    const interest = async () => (await db.payment.findMany({ where: { refType: 'GIRVI', refId: (await db.girviLoan.findUniqueOrThrow({ where: { id: girviId } })).loanNo, flowKind: { in: ['GIRVI_PRINCIPAL_IN', 'GIRVI_INTEREST_IN'] }, reversedOfId: null } }));

    const r = await call(queue.POST, { linkId, advanceTakenRupees: 5000 });
    expect(r.ok, r.error).toBe(true);
    expect((await interest()).reduce((n, p) => n + Number(p.amountPaise), 0)).toBe(500_000);
    const reduced = (await db.girviLoan.findUniqueOrThrow({ where: { id: girviId } })).principalPaise;
    expect(Number(reduced)).toBeLessThan(2_000_000);

    expect((await call(queue.PATCH, { linkId, uiStage: 'CANCELLED' }, undefined, 'PATCH')).ok).toBe(true);
    expect(Number((await db.girviLoan.findUniqueOrThrow({ where: { id: girviId } })).principalPaise)).toBe(2_000_000);
  });

  it('lets a customer pay everything ahead, and closes at redemption without more money', async () => {
    const girviId = await openGirvi(10_000);
    const id = await lotId(await lot([girviId], 8000));
    const linkId = (await lotRow(id)).links[0].id;
    const detail = await call((await import('@/app/api/v1/girvi/[id]/route')).GET, undefined, { id: girviId });
    const queue = await import('@/app/api/v1/repledge/waiting-queue/route');
    expect((await call(queue.POST, { linkId, advanceTakenRupees: detail.data.totalPayableRupees })).ok).toBe(true);
    expect((await db.girviLoan.findUniqueOrThrow({ where: { id: girviId } })).status).toBe('PARTIAL');

    const redeem = (await import('@/app/api/v1/girvi/[id]/redeem/route')).POST;
    expect((await call(redeem, {}, { id: girviId })).status).toBe(409);
    await db.repledgeLink.update({ where: { id: linkId }, data: { returnedOn: new Date(), status: 'RETURNED' } });
    const done = await call(redeem, {}, { id: girviId });
    expect(done.ok, done.error).toBe(true);
    expect((await db.girviLoan.findUniqueOrThrow({ where: { id: girviId } })).status).toBe('REDEEMED');
  });
});
