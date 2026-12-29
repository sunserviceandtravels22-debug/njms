// Implements: FR-PUR-04, FR-PUR-08, FR-PUR-09 | Doc: docs/plans/2026-12-29-part1b-wholesaler-scenarios-and-wiring.md §6
// Wholesaler accounts against a real database. Run with `npm run test:db`.
import { beforeAll, describe, expect, it } from 'vitest';

const enabled = process.env.NJMS_TEST_DB === '1' && /127\.0\.0\.1|localhost/.test(process.env.DATABASE_URL ?? '');

describe.skipIf(!enabled)('wholesaler account', () => {
  let db: typeof import('@/server/db').db;
  let w: typeof import('@/server/services/wholesaler');
  let userId = '';
  const rs = (n: number) => BigInt(n) * 100n;
  const run = <T>(work: (tx: any) => Promise<T>) => db.$transaction(work, { timeout: 30000 });
  const partner = async (name: string) =>
    (await db.tradePartner.create({ data: { name, partnerType: 'WHOLESALER' } })).id;
  const balance = async (vendorId: string) => (await w.balances(db, vendorId)).get(vendorId)!;
  const account = async (code: string) => {
    const s = await db.glLine.aggregate({ where: { account: { code } }, _sum: { debitPaise: true, creditPaise: true } });
    return (s._sum.debitPaise ?? 0n) - (s._sum.creditPaise ?? 0n);
  };
  const ring = (grossMg: number, makingPaise: bigint) => ({
    name: 'Test ring', category: 'Ring', metal: 'GOLD' as const, purityPpt: 916, pieces: 1, grossMg, stoneMg: 0, touchPpt: 920, makingPaise,
  });
  const receive = (vendorId: string, lines: ReturnType<typeof ring>[], extra = {}) =>
    run((tx) => w.receiveGoods(tx, { vendorId, userId, rateFixed: false, ratePaise: { GOLD: rs(10_000) }, lines, ...extra }));
  const lastEntry = (vendorId: string) => db.supplierEntry.findFirstOrThrow({ where: { vendorId }, orderBy: { createdAt: 'desc' } });

  beforeAll(async () => {
    ({ db } = await import('@/server/db'));
    w = await import('@/server/services/wholesaler');
    // Other test files clear the money tables, so start this account book empty
    await db.supplierLotUse.deleteMany();
    await db.supplierLot.deleteMany();
    await db.supplierEntry.deleteMany();
    await db.glLine.deleteMany({ where: { journal: { refType: { in: ['SUPPLIER', 'SUPPLIER_REV'] } } } });
    await db.glLine.deleteMany({ where: { account: { code: { in: ['2101', '3004', '4008'] } } } });
    userId = (await db.user.create({ data: { name: 'Owner', username: `w_${Date.now()}`, passwordHash: 'x', role: 'OWNER' } })).id;
  });

  it('runs a month of goods, cuts and payments down to nothing', async () => {
    const id = await partner('Month Test');
    const rateBefore = (await account('4008')) + (await account('3004'));
    await receive(id, [ring(100_000, rs(30_000))]);
    expect(await balance(id)).toEqual({ goldMg: 92_000, silverMg: 0, paise: rs(30_000) });

    await run((tx) => w.cutRate(tx, { vendorId: id, userId, metal: 'GOLD', fineMg: 40_000, ratePaise: rs(10_200) }));
    expect(await balance(id)).toEqual({ goldMg: 52_000, silverMg: 0, paise: rs(438_000) });
    await run((tx) => w.payMoney(tx, { vendorId: id, userId, paise: rs(200_000), mode: 'CASH' }));
    await run((tx) => w.payMetal(tx, { vendorId: id, userId, metal: 'GOLD', fineMg: 24_000, source: 'OLD_METAL', costPaise: rs(235_000), against: 'GRAMS' }));
    await run((tx) => w.payMetal(tx, { vendorId: id, userId, metal: 'SILVER', fineMg: 500_000, source: 'BULLION', costPaise: rs(58_000), against: 'RUPEES', agreedRatePaise: rs(120) }));
    expect(await balance(id)).toEqual({ goldMg: 28_000, silverMg: 0, paise: rs(178_000) });
    await run((tx) => w.cutRate(tx, { vendorId: id, userId, metal: 'GOLD', fineMg: 28_000, ratePaise: rs(9_800) }));
    await run((tx) => w.payMoney(tx, { vendorId: id, userId, paise: rs(452_400), mode: 'BANK' }));

    expect(await balance(id)).toEqual({ goldMg: 0, silverMg: 0, paise: 0n });
    // gains 12,600 less loss 8,000
    expect((await account('4008')) + (await account('3004')) - rateBefore).toBe(-rs(4_600));
    expect(await w.healthCheck(db)).toEqual([]);
  });

  it('uses an advance for the next goods, at the rate already agreed', async () => {
    const id = await partner('Advance Test');
    await run((tx) => w.cutRate(tx, { vendorId: id, userId, metal: 'GOLD', fineMg: 50_000, ratePaise: rs(10_000) }));
    expect(await balance(id)).toEqual({ goldMg: -50_000, silverMg: 0, paise: rs(500_000) });
    await run((tx) => w.payMoney(tx, { vendorId: id, userId, paise: rs(500_000), mode: 'CASH' }));
    const bill = await receive(id, [ring(50_000, 0n)], { ratePaise: { GOLD: rs(10_500) } });
    const item = await db.inventoryItem.findUniqueOrThrow({ where: { id: bill.itemIds[0] } });
    expect(item.costPaise).toBe(rs(460_000));
    expect((await balance(id)).goldMg).toBe(-4_000);
    expect(await w.healthCheck(db)).toEqual([]);
  });

  it('reverses entries only in order, and gives back exactly what was taken', async () => {
    const id = await partner('Reverse Test');
    await receive(id, [ring(10_000, rs(1_000))]);
    const bill = await lastEntry(id);
    await run((tx) => w.cutRate(tx, { vendorId: id, userId, metal: 'GOLD', fineMg: 3_333, ratePaise: rs(11_000) }));
    const cut = await lastEntry(id);

    await expect(run((tx) => w.reverseEntry(tx, { entryId: bill.id, userId, reason: 'wrong' }))).rejects.toThrow('Reverse them first');
    await run((tx) => w.reverseEntry(tx, { entryId: cut.id, userId, reason: 'wrong rate' }));
    expect(await balance(id)).toEqual({ goldMg: 9_200, silverMg: 0, paise: rs(1_000) });
    await expect(run((tx) => w.reverseEntry(tx, { entryId: cut.id, userId, reason: 'again' }))).rejects.toThrow('already reversed');

    await run((tx) => w.reverseEntry(tx, { entryId: bill.id, userId, reason: 'entered twice' }));
    expect(await balance(id)).toEqual({ goldMg: 0, silverMg: 0, paise: 0n });
    expect(await w.healthCheck(db)).toEqual([]);
  });

  it('returns goods, part of them already cut', async () => {
    const id = await partner('Return Test');
    await receive(id, [ring(10_000, rs(1_000))]);
    await run((tx) => w.cutRate(tx, { vendorId: id, userId, metal: 'GOLD', fineMg: 5_000, ratePaise: rs(10_100) }));
    const [bill] = await w.billLines(db, id);
    await expect(run((tx) => w.returnGoods(tx, { vendorId: id, userId, billLineId: bill.lines[0].id }))).rejects.toThrow('already cut');
    await run((tx) => w.returnGoods(tx, { vendorId: id, userId, billLineId: bill.lines[0].id, ratePaise: rs(10_100) }));
    expect(await balance(id)).toEqual({ goldMg: 0, silverMg: 0, paise: 0n });
    expect(await w.healthCheck(db)).toEqual([]);
  });

  it('takes opening balances, discounts and charges with a reason', async () => {
    const id = await partner('Opening Test');
    await run((tx) => w.adjust(tx, { vendorId: id, userId, kind: 'OPENING', metal: 'GOLD', fineMg: 12_000, ratePaise: rs(9_000), paise: rs(5_000) }));
    await expect(run((tx) => w.adjust(tx, { vendorId: id, userId, kind: 'DISCOUNT', paise: -rs(500) }))).rejects.toThrow('reason');
    await run((tx) => w.adjust(tx, { vendorId: id, userId, kind: 'DISCOUNT', paise: -rs(500), note: 'round off' }));
    await run((tx) => w.adjust(tx, { vendorId: id, userId, kind: 'CORRECTION', metal: 'GOLD', fineMg: -2_000, ratePaise: rs(9_000), note: 'short weight' }));
    expect(await balance(id)).toEqual({ goldMg: 10_000, silverMg: 0, paise: rs(4_500) });
    expect(await w.healthCheck(db)).toEqual([]);
  });
});
