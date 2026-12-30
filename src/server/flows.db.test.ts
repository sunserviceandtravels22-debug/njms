// Implements: Doc: docs/plans/2026-12-29-reconstruction-plan.md §25
// Saves, cancels and totals on a real database. Runs only against a throwaway local database:
//   NJMS_TEST_DB=1 DATABASE_URL=mysql://root@127.0.0.1:3399/<empty db> (after `prisma db push`)
// Synthetic data only.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const enabled = process.env.NJMS_TEST_DB === '1' && /@(127\.0\.0\.1|localhost)[:/]/.test(process.env.DATABASE_URL ?? '');

const who = vi.hoisted(() => ({ user: null as any }));
vi.mock('@/server/auth', async (orig) => ({ ...(await orig<any>()), getSessionUser: async () => who.user }));
vi.mock('@/server/auth/pinGate', () => ({ PinGate: { authorize: async () => ({ authorized: true }) } }));

const call = async (handler: any, body?: unknown, params?: Record<string, string>, url = 'http://localhost/x') => {
  const request = new NextRequest(url, body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body) });
  const res = await handler(request, { params });
  return { status: res.status as number, json: await res.json() };
};
const ok = (r: { json: any }) => {
  expect(r.json.ok, JSON.stringify(r.json)).not.toBe(false);
  return r.json;
};
// India days, as the app counts them
const daysAgo = (n: number) => new Date(Date.now() + 5.5 * 3_600_000 - n * 86_400_000).toISOString().slice(0, 10);

describe.skipIf(!enabled)('money and stock flows', () => {
  let db: typeof import('@/server/db').db;
  let customerId = '';

  /** Balance of every account: debit positive. */
  const books = async () => {
    const lines = await db.glLine.findMany({ include: { account: true } });
    const out: Record<string, bigint> = {};
    for (const l of lines) out[l.account.code] = (out[l.account.code] ?? 0n) + l.debitPaise - l.creditPaise;
    return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== 0n));
  };
  const clearMoney = async () => {
    await db.glLine.deleteMany();
    await db.glJournal.deleteMany();
    await db.payment.deleteMany();
  };
  const ledgerOf = async (itemId: string) => {
    const s = await db.stockMovement.aggregate({ where: { itemId }, _sum: { pieces: true, netMg: true } });
    return [s._sum.pieces ?? 0, s._sum.netMg ?? 0];
  };
  const stockOf = async (id: string) => {
    const i = await db.inventoryItem.findUniqueOrThrow({ where: { id } });
    return [i.quantity, i.netWeightMg, i.status];
  };
  const addStock = async (name: string, grams: number, quantity: number) => {
    const { POST } = await import('@/app/api/v1/inventory/route');
    await call(POST, { name, category: 'Ring', metal: 'GOLD', purityPpt: 916, grossWeightGrams: grams, netWeightGrams: grams, quantity, tagNo: name, sku: name });
    return db.inventoryItem.findFirstOrThrow({ where: { name } });
  };
  const bill = async (item: { id: string; name: string }, grams: number, extra: Record<string, unknown> = {}) => {
    const { POST } = await import('@/app/api/v1/sales/pos/route');
    return call(POST, {
      customerId,
      items: [{ inventoryItemId: item.id, name: item.name, metal: 'GOLD', purityPpt: 916, grossWeightMg: grams * 1000, ratePaisePerGram: '700000', makingType: 'FLAT', makingValuePaise: '0', huid: 'ABC123', piecesSold: 1 }],
      cashPaise: String(grams * 700000),
      ...extra,
    });
  };

  beforeAll(async () => {
    ({ db } = await import('@/server/db'));
    who.user = await db.user.create({ data: { name: 'Test Owner', username: `t_${Date.now()}`, passwordHash: 'x', role: 'OWNER' } });
    customerId = (await db.customer.create({ data: { name: 'Test Buyer', phone: '9000000001', city: 'Test', relationType: 'FATHER', createdById: who.user.id } })).id;
  });

  it('lot stock: sell one ring, cancel the bill, block overselling; ledger always matches', async () => {
    const lot = await addStock('LOT-RINGS', 100, 10);
    expect(await ledgerOf(lot.id)).toEqual([10, 100_000]);
    ok(await bill(lot, 5));
    expect(await stockOf(lot.id)).toEqual([9, 95_000, 'IN_STOCK']);
    expect(await ledgerOf(lot.id)).toEqual([9, 95_000]);

    const sale = await db.sale.findFirstOrThrow({ orderBy: { createdAt: 'desc' } });
    const { POST: cancel } = await import('@/app/api/v1/sales/[id]/void/route');
    ok(await call(cancel, { reason: 'wrong bill' }, { id: sale.id }));
    expect(await stockOf(lot.id)).toEqual([10, 100_000, 'IN_STOCK']);
    expect(await ledgerOf(lot.id)).toEqual([10, 100_000]);
    expect(await books()).toEqual({});

    const too = await bill(lot, 200);
    expect(too.json.ok).toBe(false);
    expect(too.json.error).toContain('only 100.000 g');
  });

  it('a single piece cannot be billed heavier than it is, or twice', async () => {
    const piece = await addStock('ONE-CHAIN', 8, 1);
    expect((await bill(piece, 9)).json.ok).toBe(false);
    ok(await bill(piece, 8));
    expect(await ledgerOf(piece.id)).toEqual([0, 0]);
    expect((await bill(piece, 8)).json.error).toContain('not in stock');
  });

  it('bills only stock pieces, with metal and purity taken from stock', async () => {
    const { POST } = await import('@/app/api/v1/sales/pos/route');
    const typed = await call(POST, {
      customerId,
      items: [{ name: 'Typed ring', metal: 'GOLD', purityPpt: 916, grossWeightMg: 5000, ratePaisePerGram: '700000' }],
      cashPaise: '3500000',
    });
    expect(typed.json.error).toContain('not a stock item');

    const piece = await addStock('TRUE-RING', 6, 1);
    ok(await bill(piece, 6, {}));
    const line = await db.saleItem.findFirstOrThrow({ where: { inventoryItemId: piece.id } });
    expect([line.metal, line.purityPpt, line.tagNo]).toEqual(['GOLD', 916, piece.tagNo]);

    const light = await addStock('LIGHT-RING', 6, 1);
    expect((await bill(light, 5)).json.error).toContain('give a reason');
  });

  it('takes a repair charge with no stock item, and the books balance', async () => {
    const { POST } = await import('@/app/api/v1/sales/pos/route');
    ok(await call(POST, { customerId, items: [], serviceChargePaise: '25000', serviceNote: 'Polish', cashPaise: '25750' }));
    const sale = await db.sale.findFirstOrThrow({ orderBy: { createdAt: 'desc' } });
    expect([sale.serviceChargePaise, sale.subtotalPaise, sale.serviceNote]).toEqual([25000n, 25000n, 'Polish']);
  });

  it('paying a financier interest never pays off the principal', async () => {
    const loan = await db.repledgeLoan.create({
      data: { loanNo: 'RP-TEST-1', vendorId: 'v-test', date: new Date(daysAgo(60)), principalPaise: 1_000_000n, metal: 'GOLD', rateBp: 150, interestType: 'SIMPLE', ratePeriod: 'MONTH', createdById: who.user.id },
    });
    const { POST } = await import('@/app/api/v1/repledge/[id]/settle/route');
    for (const n of [1, 2]) ok(await call(POST, { interestPaidPaise: 600_000, paymentMode: 'CASH', notes: 'interest ' + n }, { id: loan.id }));
    expect((await db.repledgeLoan.findUniqueOrThrow({ where: { id: loan.id } })).status).not.toBe('CLOSED');
    ok(await call(POST, { principalPaidPaise: 1_000_000, paymentMode: 'CASH' }, { id: loan.id }));
    expect((await db.repledgeLoan.findUniqueOrThrow({ where: { id: loan.id } })).status).toBe('CLOSED');
  });

  it('records the cost of goods, and shows sold goods the wholesaler has not been paid for', async () => {
    const w = await import('@/server/services/wholesaler');
    const id = (await db.tradePartner.create({ data: { name: 'Cost Test', partnerType: 'WHOLESALER' } })).id;
    const got = await db.$transaction((tx) =>
      w.receiveGoods(tx, {
        vendorId: id, userId: who.user.id, rateFixed: false, ratePaise: { GOLD: 1_000_000n },
        lines: [{ name: 'Cost ring', category: 'Ring', metal: 'GOLD', purityPpt: 916, pieces: 1, grossMg: 10_000, stoneMg: 0, touchPpt: 920, makingPaise: 300_000n }],
      }),
    );
    const item = await db.inventoryItem.findUniqueOrThrow({ where: { id: got.itemIds[0] } });
    ok(await bill(item, 10));
    const sale = await db.sale.findFirstOrThrow({ orderBy: { createdAt: 'desc' }, include: { items: true } });
    expect(sale.items[0].costPaise).toBe(9_500_000n);
    const cogs = async () => {
      const s = await db.glLine.aggregate({ where: { account: { code: '4003' }, journal: { refId: sale.invoiceNo } }, _sum: { debitPaise: true, creditPaise: true } });
      return (s._sum.debitPaise ?? 0n) - (s._sum.creditPaise ?? 0n);
    };
    expect(await cogs()).toBe(9_500_000n);
    expect((await w.billLines(db, id))[0].lines[0].uncoveredMg).toBe(9_200);
    expect((await w.balances(db, id)).get(id)!.goldMg).toBe(9_200);

    const { POST: cancel } = await import('@/app/api/v1/sales/[id]/void/route');
    ok(await call(cancel, { reason: 'test' }, { id: sale.id }));
    expect((await w.billLines(db, id))[0].lines[0].uncoveredMg).toBe(0);
    expect(await w.healthCheck(db)).toEqual([]);
    const net = await db.glJournal.findMany({ where: { refId: sale.invoiceNo }, include: { lines: { include: { account: true } } } });
    expect(net.flatMap((j) => j.lines).filter((l) => l.account.code === '4003').reduce((n, l) => n + l.debitPaise - l.creditPaise, 0n)).toBe(0n);
  });

  it('cash book entries reach the accounts and reverse fully', async () => {
    await clearMoney();
    const { POST } = await import('@/app/api/v1/cash-txns/route');
    // The drawer is empty on a new database, so the screen's "save anyway" is sent too
    const entry = ok(await call(POST, { direction: 'OUT', mode: 'CASH', flowKind: 'EXPENSE', amountPaise: '50000', confirmed: true }));
    expect(await books()).toEqual({ '4006': 50000n, '1001': -50000n });
    const { POST: cancel } = await import('@/app/api/v1/cash-txns/[id]/cancel/route');
    ok(await call(cancel, { reason: 'typed twice' }, { id: entry.data.id }));
    expect(await books()).toEqual({});
  });

  it('lending on udhari and collecting more than owed keeps the extra as advance', async () => {
    await clearMoney();
    await db.creditPayment.deleteMany();
    await db.customerCredit.deleteMany();
    const { POST: lend } = await import('@/app/api/v1/credit/promissory/route');
    ok(await call(lend, { customerId, principalRupees: 1000, promiseDate: daysAgo(-30), source: 'CASH_GIVEN' }));
    expect(await books()).toEqual({ '1005': 100000n, '1001': -100000n });
    const { POST: collect } = await import('@/app/api/v1/credit/route');
    ok(await call(collect, { customerId, amountRupees: 1200 }));
    expect(await books()).toEqual({ '1001': 20000n, '2007': -20000n });
  });

  it('the same save twice in a row is refused', async () => {
    const { POST } = await import('@/app/api/v1/cash-txns/route');
    const body = { direction: 'IN', mode: 'CASH', flowKind: 'OTHER_INCOME', amountPaise: '12345' };
    ok(await call(POST, body));
    const again = await call(POST, body);
    expect(again.status).toBe(409);
  });

  it('staff cannot cancel a bill', async () => {
    const owner = who.user;
    who.user = { ...owner, role: 'STAFF' };
    const { POST } = await import('@/app/api/v1/sales/[id]/void/route');
    expect((await call(POST, {}, { id: 'none' })).status).toBe(403);
    who.user = owner;
  });

  it('girvi part payment charges the reduced principal from that day', async () => {
    const { POST: open } = await import('@/app/api/v1/girvi/route');
    ok(await call(open, { customerId, principalRupees: 50000, aboveRoomReason: 'test', interestRatePerMonthPct: 2, interestMode: 'SIMPLE', loanDate: daysAgo(179), items: [{ name: 'Chain', metal: 'GOLD', purity: '22K', grossWeightGrams: 20 }] }));
    const loan = await db.girviLoan.findFirstOrThrow({ where: { customerId }, orderBy: { createdAt: 'desc' } });
    const { POST: pay } = await import('@/app/api/v1/girvi/[id]/part-payment/route');
    ok(await call(pay, { totalPaidRupees: 10000, paymentDate: daysAgo(90) }, { id: loan.id }));
    const { girviAccount } = await import('@/server/services/girviAccount');
    const due = await girviAccount(await db.girviLoan.findUniqueOrThrow({ where: { id: loan.id } }), new Date());
    expect([due.principalOpenPaise, due.interestDuePaise]).toEqual([4_300_000n, 258_000n]);
  });

  it('a saved bill stays as printed, is counted on reprint, and invents no shop details', async () => {
    const item = await addStock('BILL-RING', 4, 1);
    ok(await bill(item, 4));
    const sale = await db.sale.findFirstOrThrow({ orderBy: { createdAt: 'desc' } });
    const route = await import('@/app/api/v1/sales/[id]/invoice/route');
    const first = ok(await call(route.GET, undefined, { id: sale.id })).invoice;
    expect([first.store.gstin, first.store.address, first.printCount]).toEqual(['', '', 0]);
    await db.customer.update({ where: { id: customerId }, data: { name: 'Renamed Later' } });
    ok(await call(route.POST, {}, { id: sale.id }));
    const again = ok(await call(route.GET, undefined, { id: sale.id })).invoice;
    expect([again.customer.name, again.printCount]).toEqual([first.customer.name, 1]);
  });

  it('every report, the customer page and the packet view run on real data', async () => {
    const { REPORTS } = await import('@/server/reports');
    const range = { from: new Date(daysAgo(400)), to: new Date(daysAgo(-1)) };
    for (const report of REPORTS) {
      const result = await report.run(range);
      expect(Array.isArray(result.rows), report.id).toBe(true);
    }
    const check = await REPORTS.find((r) => r.id === 'stock-check')!.run(range);
    expect(check.rows).toEqual([]);

    const { partyLedger } = await import('@/server/services/partyLedger');
    const party = await partyLedger(customerId);
    expect(party!.entries.length).toBeGreaterThan(0);
    expect(party!.money.netRupees).toBe(
      Math.round((party!.money.girviPrincipalRupees + party!.money.girviInterestRupees + party!.money.udhariRupees - party!.money.advanceRupees) * 100) / 100,
    );
    const { GET } = await import('@/app/api/v1/repledge/packets/route');
    expect((await (await GET()).json()).ok).toBe(true);
  });

  it('a backup restores into an empty database with the same totals, and a wrong key fails', async () => {
    const { collect, seal, open, restore } = await import('@/server/backup/backupFormat');
    const { PrismaClient } = await import('@prisma/client');
    const { execSync } = await import('node:child_process');
    const file = seal(await collect(db), 'test-key-test-key-test');
    expect(() => open(file, 'another-key-another-key')).toThrow('Wrong backup key');

    const url = process.env.DATABASE_URL!.replace(/\/([^/?]+)(\?.*)?$/, '/njms_restore');
    execSync('npx prisma db push --skip-generate --accept-data-loss --force-reset', { env: { ...process.env, DATABASE_URL: url }, stdio: 'ignore' });
    const target = new PrismaClient({ datasources: { db: { url } } });
    try {
      const backup = open(file, 'test-key-test-key-test');
      await restore(target, backup);
      const again = await collect(target);
      expect(again.totals).toEqual(backup.totals);
      expect(again.counts).toEqual(backup.counts);
      await expect(restore(target, backup)).rejects.toThrow('not empty');
    } finally {
      await target.$disconnect();
    }
  }, 120_000);

  it('every accounts entry balances', async () => {
    const journals = await db.glJournal.findMany({ include: { lines: true } });
    for (const j of journals) {
      expect(j.lines.reduce((n, l) => n + l.debitPaise - l.creditPaise, 0n)).toBe(0n);
    }
  });
});
