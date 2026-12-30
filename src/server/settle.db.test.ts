// Implements: FR-GIR-15, FR-ORD-05 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §0
// Auction, order delivery and karigar pay on a throwaway database. Made-up records only.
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

describe.skipIf(!enabled)('auction, delivery and karigar pay', () => {
  let db: typeof import('@/server/db').db;
  let customerId = '';

  beforeAll(async () => {
    ({ db } = await import('@/server/db'));
    who.user = await db.user.create({ data: { name: 'Owner', username: `s_${Date.now()}`, passwordHash: 'x', role: 'OWNER' } });
    customerId = (await db.customer.create({ data: { name: 'Settle Test', phone: '9000000013', city: 'Test', relationType: 'FATHER', createdById: who.user.id } })).id;
    await db.dailyRate.deleteMany();
    await db.dailyRate.create({ data: { date: new Date(ago(0)), metal: 'GOLD', purityPpt: 999, ratePaisePerGram: 700000n, updatedById: who.user.id } });
  });

  it('takes interest and costs first at auction, and pays the surplus once', async () => {
    const created = await call((await import('@/app/api/v1/girvi/route')).POST, {
      customerId,
      principalRupees: 10_000,
      interestRatePerMonthPct: 2,
      aboveRoomReason: 'test',
      interestMode: 'SIMPLE',
      loanDate: ago(400),
      items: [{ ornamentType: 'Bangle', metal: 'GOLD', purity: '22K', grossWeightGrams: 10 }],
    });
    const id = created.data.id;
    const r = await call((await import('@/app/api/v1/girvi/[id]/liquidate/route')).POST, { recoveredPaise: '2000000', noticeCostPaise: '10000', pin: '1' }, { id });
    expect(r.ok, r.error).toBe(true);
    const row = await db.girviLiquidationEvent.findUniqueOrThrow({ where: { loanId: id }, include: { surplus: true } });
    expect(row.interestPaise > 200_000n).toBe(true);
    expect(row.surplusPaise).toBe(2_000_000n - 1_000_000n - row.interestPaise - 10_000n);

    const pay = (await import('@/app/api/v1/girvi/[id]/surplus/route')).POST;
    expect((await call(pay, { paymentMode: 'CASH' }, { id })).ok).toBe(true);
    expect((await call(pay, { paymentMode: 'CASH' }, { id })).status).toBe(409);
    const lines = await db.glLine.findMany({ where: { account: { code: '2008' } } });
    expect(lines.reduce((n, l) => n + l.creditPaise - l.debitPaise, 0n)).toBe(0n);
  });

  const order = async (price: bigint) =>
    db.customOrder.create({
      data: {
        orderNo: `ORD-T-${Math.round(Math.random() * 1e6)}`,
        customerId,
        ornamentTitle: 'Test ring',
        category: 'RING',
        metal: 'GOLD',
        targetPurityPpt: 916,
        targetGrossWeightMg: 5000,
        minAcceptableWeightMg: 4800,
        maxAcceptableWeightMg: 5200,
        orderDate: new Date(ago(0)),
        customAgreedQuotedPricePaise: price,
        systemCalculatedEstimatePaise: 0n,
        customerPromiseDate: new Date(ago(-10)),
        karigarTargetDate: new Date(ago(-5)),
        createdById: who.user.id,
      } as any,
    });

  it('does not deliver free, or put a balance on udhari unasked', async () => {
    const deliver = (await import('@/app/api/v1/orders/custom/[id]/deliver-to-sale/route')).POST;
    expect((await call(deliver, {}, { id: (await order(0n)).id })).error).toContain('price');

    const o = await order(3_000_000n);
    expect((await call(deliver, { balancePaidRupees: '10000' }, { id: o.id })).code).toBe('BALANCE_UNPAID');
    expect(await db.sale.count({ where: { customerId } })).toBe(0);

    const done = await call(deliver, { balancePaidRupees: '10000', paymentMode: 'UPI', onCredit: true }, { id: o.id });
    expect(done.ok, done.error).toBe(true);
    const sale = await db.sale.findFirstOrThrow({ where: { customerId }, include: { items: true } });
    expect([Number(sale.paidPaise), Number(sale.promissoryCreditPaise)]).toEqual([1_000_000, 2_000_000]);
    expect(Number(sale.items[0].ratePaisePerGram)).toBe(Math.round((700000 * 916) / 999));
    expect(sale.items[0].costIsEstimate).toBe(true);
  });

  it('puts karigar labour in the cash book', async () => {
    const o = await order(1_000_000n);
    await db.karigarJobCard.create({
      data: {
        cardNo: `JC-${Date.now()}`,
        customOrderId: o.id,
        karigarVendorId: 'Made-up Karigar',
        issuedDate: new Date(ago(3)),
        targetCompletionDate: new Date(ago(0)),
        metalIssuedMg: 5000,
        metalIssuedFineMg: 4580,
        makingLaborRatePaise: 0n,
        byUserId: who.user.id,
      },
    });
    const reconcile = (await import('@/app/api/v1/orders/custom/[id]/reconcile-karigar/route')).PUT;
    const body = { finishedGrossWeightGrams: 4.9, laborPaidRupees: 1500, confirmed: true };
    const r = await call(reconcile, body, { id: o.id }, 'PUT');
    expect(r.ok, r.error).toBe(true);
    const paid = await db.payment.findFirstOrThrow({ where: { flowKind: 'KARIGAR_LABOUR' } });
    expect([paid.direction, Number(paid.amountPaise), paid.party]).toEqual(['OUT', 150_000, 'Made-up Karigar']);
  });
});
