// Implements: FR-DOC-01, FR-GIR-16 | Doc: docs/plans/2026-12-30-part10b-documents-and-counter-steps.md §3, §6
// Papers and buy-back on a throwaway database. Made-up records only.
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

describe.skipIf(!enabled)('papers and buy-back', () => {
  let db: typeof import('@/server/db').db;
  let customerId = '';

  const open = async (principalRupees: number, grams: number[]) => {
    const { POST } = await import('@/app/api/v1/girvi/route');
    const r = await call(POST, {
      customerId,
      principalRupees,
      aboveRoomReason: 'test',
      interestRatePerMonthPct: 2,
      interestMode: 'SIMPLE',
      loanDate: ago(150),
      items: grams.map((g, i) => ({ ornamentType: `Chain ${i + 1}`, metal: 'GOLD', purity: '22K', grossWeightGrams: g })),
    });
    expect(r.ok, r.error).toBe(true);
    const loan = await db.girviLoan.findUniqueOrThrow({ where: { id: r.data.id }, include: { items: { orderBy: { grossWeightMg: 'asc' } } } });
    return loan;
  };
  const loanRow = (id: string) => db.girviLoan.findUniqueOrThrow({ where: { id }, include: { items: true } });
  const cashNet = async () => {
    const rows = await db.payment.findMany({ where: { mode: 'CASH' } });
    return rows.reduce((n, p) => n + (p.direction === 'IN' ? 1 : -1) * Number(p.amountPaise), 0) / 100;
  };
  const account = async (code: string) => {
    const lines = await db.glLine.findMany({ where: { account: { code } } });
    return Number(lines.reduce((n, l) => n + l.debitPaise - l.creditPaise, 0n)) / 100;
  };
  const buy = async (body: Record<string, unknown>) =>
    call((await import('@/app/api/v1/girvi/buy-back/route')).POST, {
      customerId,
      goldRatePaise: 600_000,
      silverRatePaise: 0,
      ownershipDeclared: true,
      adultConfirmed: true,
      ...body,
    });
  const paper = async (type: string, recordId: string) => call((await import('@/app/api/v1/papers/route')).POST, { type, recordId });

  beforeAll(async () => {
    ({ db } = await import('@/server/db'));
    who.user = await db.user.create({ data: { name: 'Owner', username: `d_${Date.now()}`, passwordHash: 'x', role: 'OWNER' } });
    customerId = (
      await db.customer.create({ data: { name: 'Paper Test', phone: '9000000016', city: 'Test', relationType: 'FATHER', identityDocNumber: '111122223333', createdById: who.user.id } })
    ).id;
    await db.dailyRate.deleteMany();
    await db.dailyRate.create({ data: { date: new Date(ago(0)), metal: 'GOLD', purityPpt: 999, ratePaisePerGram: 700000n, updatedById: who.user.id } });
  });

  it('numbers a receipt, keeps it as printed, and puts no shop figure on the customer copy', async () => {
    const loan = await open(20_000, [10]);
    const paid = await call((await import('@/app/api/v1/girvi/[id]/part-payment/route')).POST, { principalPaidRupees: 5000, interestPaidRupees: 1000 }, { id: loan.id });
    expect(paid.ok, paid.error).toBe(true);

    const first = await paper('GIRVI_RECEIPT', `${loan.id}|${paid.data.receiptNo}`);
    expect(first.ok, first.error).toBe(true);
    const { doc } = first.data;
    expect(doc.number).toBe(paid.data.receiptNo);
    const customerCopy = JSON.stringify(doc.customer);
    for (const shopOnly of ['Metal held', 'Room', 'Cover', 'value', '111122223333']) expect(customerCopy).not.toContain(shopOnly);
    expect(customerCopy).toContain('••••3333');
    expect(JSON.stringify(doc.office)).toContain('Metal held');

    await db.customer.update({ where: { id: customerId }, data: { city: 'Changed later' } });
    const again = await paper('GIRVI_RECEIPT', `${loan.id}|${paid.data.receiptNo}`);
    expect([again.data.id, JSON.stringify(again.data.doc)]).toEqual([first.data.id, JSON.stringify(doc)]);
  });

  it('closes a loan by buying the ornaments, with only the difference in cash, and can undo it', async () => {
    const loan = await open(30_000, [10]);
    const before = { cash: await cashNet(), receivable: await account('1006'), oldMetal: await account('1008') };
    const r = await buy({ itemIds: loan.items.map((i) => i.id), difference: 'PAY' });
    expect(r.ok, r.error).toBe(true);

    const after = await loanRow(loan.id);
    expect([after.status, after.handoverState, after.items[0].isReleased]).toEqual(['REDEEMED', 'SETTLED', true]);
    const price = 54_960; // 10 g at 91.6% of ₹6,000
    const voucher = await db.oldGoldVoucher.findUniqueOrThrow({ where: { id: r.data.voucherId } });
    expect(Number(voucher.totalAgreedPaise)).toBe(price * 100);
    const info = JSON.parse(voucher.notes!);
    expect(before.cash - (await cashNet())).toBeCloseTo(info.payOutPaise / 100, 2);
    expect(info.payOutPaise).toBe(price * 100 - info.principalPaise - info.interestPaise);
    expect((await account('1008')) - before.oldMetal).toBeCloseTo(price, 2);
    expect(before.receivable - (await account('1006'))).toBeCloseTo(30_000, 2);

    const receipt = await paper('BUY_BACK', r.data.voucherId);
    expect(receipt.data.doc.number).toMatch(/^GB-/);
    expect(JSON.stringify(receipt.data.doc.customer)).not.toContain('Margin');

    const undone = await buy({ action: 'reverse', voucherId: r.data.voucherId, reason: 'changed their mind' });
    expect(undone.ok, undone.error).toBe(true);
    const back = await loanRow(loan.id);
    expect([back.status, Number(back.principalPaise), back.handoverState, back.items[0].isReleased]).toEqual(['ACTIVE', 3_000_000, 'ACTIVE', false]);
    expect(await cashNet()).toBeCloseTo(before.cash, 2);
    expect(await account('1008')).toBeCloseTo(before.oldMetal, 2);
    expect(await account('1006')).toBeCloseTo(before.receivable, 2);
  });

  it('can leave the loan open on the ornaments that stay', async () => {
    const loan = await open(30_000, [2, 10]);
    const refused = await buy({ itemIds: [loan.items[0].id], difference: 'PAY' });
    expect(refused.error).toContain('shortfall');
    const r = await buy({ itemIds: [loan.items[0].id], difference: 'KEEP_OPEN' });
    expect(r.ok, r.error).toBe(true);
    const after = await loanRow(loan.id);
    expect(after.status).toBe('PARTIAL');
    expect(Number(after.principalPaise)).toBeLessThan(3_000_000);
    expect(after.items.filter((i) => i.isReleased)).toHaveLength(1);
  });

  it('puts a shortfall on udhari when the price is below the loan', async () => {
    const loan = await open(40_000, [5]);
    const r = await buy({ itemIds: loan.items.map((i) => i.id), difference: 'UDHARI' });
    expect(r.ok, r.error).toBe(true);
    const info = JSON.parse((await db.oldGoldVoucher.findUniqueOrThrow({ where: { id: r.data.voucherId } })).notes!);
    const credit = await db.customerCredit.findUniqueOrThrow({ where: { id: info.creditId } });
    expect(Number(credit.outstandingPrincipalPaise)).toBe(info.udhariPaise);
    expect((await loanRow(loan.id)).status).toBe('REDEEMED');
  });

  it('refuses without the declarations, and without the ticket being the customer’s', async () => {
    const loan = await open(1000, [3]);
    expect((await buy({ itemIds: loan.items.map((i) => i.id), ownershipDeclared: false })).error).toContain('declare');
    expect((await buy({ itemIds: loan.items.map((i) => i.id), customerId: 'someone-else' })).error).toContain('own tickets');
  });
});
