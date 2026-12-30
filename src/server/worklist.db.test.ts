// Implements: FR-REP-03, FR-SRC-01 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §0
// Reversing a vendor payment, the stuck-work check, alerts and search. Made-up records only.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const enabled = process.env.NJMS_TEST_DB === '1' && /@(127\.0\.0\.1|localhost)[:/]/.test(process.env.DATABASE_URL ?? '');

const who = vi.hoisted(() => ({ user: null as any }));
vi.mock('@/server/auth', async (orig) => ({ ...(await orig<any>()), getSessionUser: async () => who.user }));
vi.mock('@/server/auth/pinGate', () => ({ PinGate: { authorize: async () => ({ authorized: true }) } }));

const call = async (handler: any, body?: unknown, params?: Record<string, string>, query = '') => {
  const request = new NextRequest(
    `http://localhost/x${query}`,
    body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body), headers: { 'Idempotency-Key': crypto.randomUUID() } },
  );
  const res = await handler(request, { params });
  return { status: res.status as number, ...(await res.json()) };
};
const ago = (n: number) => new Date(Date.now() + 5.5 * 3_600_000 - n * 86_400_000).toISOString().slice(0, 10);

describe.skipIf(!enabled)('reversal, stuck work, alerts and search', () => {
  let db: typeof import('@/server/db').db;
  let customerId = '';
  let girviId = '';

  beforeAll(async () => {
    ({ db } = await import('@/server/db'));
    who.user = await db.user.create({ data: { name: 'Owner', username: `w_${Date.now()}`, passwordHash: 'x', role: 'OWNER' } });
    customerId = (await db.customer.create({ data: { name: 'Qamla Devi Test', phone: '9812345670', city: 'Test', relationType: 'FATHER', createdById: who.user.id } })).id;
    const made = await call((await import('@/app/api/v1/girvi/route')).POST, {
      customerId,
      principalRupees: 9000,
      interestRatePerMonthPct: 2,
      aboveRoomReason: 'test',
      interestMode: 'SIMPLE',
      loanDate: ago(40),
      items: [{ ornamentType: 'Payal', metal: 'SILVER', purity: '925', grossWeightGrams: 100 }],
    });
    expect(made.ok, made.error).toBe(true);
    girviId = made.data.id;
  });

  it('takes a vendor payment back and reopens the lot', async () => {
    const lot = await call((await import('@/app/api/v1/repledge/route')).POST, {
      vendorId: 'Made-up Lender',
      principalRupees: 5000,
      rateBp: 150,
      selectedGirviIds: [girviId],
      repledgeDate: ago(20),
    });
    expect(lot.ok, lot.error).toBe(true);
    const row = await db.repledgeLoan.findFirstOrThrow({ orderBy: { createdAt: 'desc' }, include: { links: true } });
    const settle = (await import('@/app/api/v1/repledge/[id]/settle/route')).POST;
    expect((await call(settle, { principalPaidPaise: '500000', interestPaidPaise: '100000' }, { id: row.id })).ok).toBe(true);
    expect((await db.repledgeLoan.findUniqueOrThrow({ where: { id: row.id } })).status).toBe('CLOSED');

    const reverse = await import('@/app/api/v1/repledge/[id]/reverse/route');
    const [paid] = (await call(reverse.GET, undefined, { id: row.id })).data;
    const r = await call(reverse.POST, { settlementId: paid.id, reason: 'never paid', packetsStillWithVendor: true }, { id: row.id });
    expect(r.ok, r.error).toBe(true);
    const after = await db.repledgeLoan.findUniqueOrThrow({ where: { id: row.id }, include: { links: true } });
    expect([after.status, after.links[0].returnedOn]).toEqual(['ACTIVE', null]);
    const { vendorOwed } = await import('@/server/services/vendorInterest');
    expect((await vendorOwed(db, after, ago(0))).principalPaise).toBe(500_000n);
    expect((await call(reverse.POST, { settlementId: paid.id, reason: 'again' }, { id: row.id })).status).toBe(409);
  });

  it('checks for stuck work without crashing, and closes what is settled', async () => {
    const { runExceptionScan } = await import('@/server/jobs/exceptionScanner');
    await db.jangadVoucher.create({
      data: { voucherNo: `JNG-T-${Date.now()}`, customerId, issuedDate: new Date(ago(9)), returnDeadline: new Date(ago(2)), createdById: who.user.id },
    });
    await db.girviLoan.update({ where: { id: girviId }, data: { dueDate: new Date(ago(5)) } });
    await runExceptionScan();
    const mine = () => db.exceptionRecord.findFirst({ where: { entityId: girviId, exceptionType: 'GIRVI_OVERDUE' }, orderBy: { createdAt: 'desc' } });
    expect((await mine())?.status).toBe('OPEN');
    expect(await db.exceptionRecord.count({ where: { exceptionType: 'JANGAD_DEFAULT' } })).toBeGreaterThan(0);

    await db.girviLoan.update({ where: { id: girviId }, data: { dueDate: new Date(ago(-30)) } });
    await runExceptionScan();
    expect((await mine())?.status).toBe('CLOSED');
  });

  it('raises a tray difference and clears it once it matches', async () => {
    const { evaluateThresholds } = await import('@/server/services/alertService');
    const tray = await db.tray.create({ data: { name: `T-${Date.now()}`, metal: 'GOLD', categories: '[]', tareMg: 0 } as any });
    const count = (scaleMg: number) =>
      db.trayCount.create({ data: { trayId: tray.id, businessDate: new Date(ago(0)), scaleMg, expectedMg: 50_000, tareMg: 0, pieces: 5, itemIds: '[]', createdById: who.user.id } });
    const open = async () =>
      db.alertInstance.count({ where: { status: 'OPEN', rule: { code: 'TRAY_VARIANCE' }, entityId: { in: (await db.trayCount.findMany({ where: { trayId: tray.id } })).map((c) => c.id) } } });
    await count(45_000);
    await evaluateThresholds();
    expect(await open()).toBe(1);
    await new Promise((r) => setTimeout(r, 1100));
    await count(50_000);
    await evaluateThresholds();
    expect(await open()).toBe(0);
  });

  it('finds a person by phone however typed, and by words in any order', async () => {
    const { GET } = await import('@/app/api/v1/search/route');
    for (const q of ['+91 98123 45670', 'devi qamla']) {
      const r = await call(GET, undefined, undefined, `?q=${encodeURIComponent(q)}`);
      expect(r.data.customers.map((c: any) => c.targetUrl), q).toContain(`/customers/${customerId}`);
      expect(r.data.girvi[0].targetUrl, q).toContain(`open=${girviId}`);
    }
  });
});
