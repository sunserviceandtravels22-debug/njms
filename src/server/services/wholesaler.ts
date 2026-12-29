// Implements: FR-PUR-01, FR-PUR-04, FR-PUR-08, FR-PUR-09 | Screen: S-24 | Doc: docs/plans/2026-12-29-part1b-wholesaler-scenarios-and-wiring.md §5
// The only code that writes wholesaler entries. Each wholesaler has two running balances,
// fine grams (per metal) and rupees. Entries are never edited; a mistake is reversed.
// Every function here runs inside one database transaction.
import { Direction, FlowKind, ItemStatus, MakingType, Metal, PayMode, PayRefType, Prisma } from '@prisma/client';
import { db } from '@/server/db';
import { glAccountForPayMode } from '@/server/services/girviCompliance';
import type { GlLineInput } from '@/server/services/glPosting';
import { postEntry, reverseEntries } from '@/server/services/accounting';
import { syncStock } from '@/server/services/stockLedger';
import { consume, owedFineMg, settle, uncoveredSoldMg, valueAt, type LotUse, type OpenLot } from '@/domain/wholesaler/lots';
import { todayInIndia } from '@/domain/dates';

type Tx = Prisma.TransactionClient;
type Client = Tx | typeof db;
export type MetalName = 'GOLD' | 'SILVER';

export class WholesalerError extends Error {}

const REF = 'SUPPLIER';
const stockAccount = (metal: MetalName) => (metal === 'SILVER' ? '1004' : '1003');
const dr = (accountCode: string, paise: bigint): GlLineInput => ({ accountCode, debitPaise: paise, creditPaise: 0n });
const cr = (accountCode: string, paise: bigint): GlLineInput => ({ accountCode, debitPaise: 0n, creditPaise: paise });
/** A positive difference is a metal rate loss, a negative one a gain. */
const rateResult = (lossPaise: bigint) => (lossPaise >= 0n ? dr('4008', lossPaise) : cr('3004', -lossPaise));
const grams = (mg: number) => (mg / 1000).toFixed(3);
const day = (d: Date) => d.toISOString().slice(0, 10);

interface Who {
  vendorId: string;
  userId: string;
  date?: string;
  note?: string;
}

/** Hold this wholesaler's account so two entries for them cannot be worked out at once. */
export async function lockWholesaler(tx: Tx, vendorId: string) {
  await tx.$queryRaw`SELECT id FROM TradePartner WHERE id = ${vendorId} FOR UPDATE`;
  const partner = await tx.tradePartner.findUnique({ where: { id: vendorId } });
  if (!partner || partner.partnerType !== 'WHOLESALER') throw new WholesalerError('Wholesaler not found.');
  return partner;
}

async function openLots(client: Client, vendorId: string, metal: MetalName, side: 'OWE' | 'ADVANCE'): Promise<OpenLot[]> {
  const lots = await client.supplierLot.findMany({ where: { vendorId, metal, side }, orderBy: [{ lotDate: 'asc' }, { createdAt: 'asc' }] });
  if (lots.length === 0) return [];
  const used = await client.supplierLotUse.groupBy({
    by: ['lotId'],
    where: { lotId: { in: lots.map((l) => l.id) } },
    _sum: { fineMg: true, valuePaise: true },
  });
  const byLot = new Map(used.map((u) => [u.lotId, u._sum]));
  return lots
    .map((l) => ({
      id: l.id,
      billLineId: l.billLineId,
      openMg: l.fineMg - (byLot.get(l.id)?.fineMg ?? 0),
      openPaise: l.valuePaise - (byLot.get(l.id)?.valuePaise ?? 0n),
    }))
    .filter((l) => l.openMg > 0);
}

const saveUses = (tx: Tx, entryId: string, uses: LotUse[]) =>
  uses.length ? tx.supplierLotUse.createMany({ data: uses.map((u) => ({ entryId, ...u })) }) : null;

async function addEntry(tx: Tx, who: Who, data: Omit<Prisma.SupplierEntryUncheckedCreateInput, 'vendorId' | 'businessDate' | 'createdById'>) {
  return tx.supplierEntry.create({
    data: { note: who.note?.slice(0, 255) || null, ...data, vendorId: who.vendorId, businessDate: new Date(who.date || todayInIndia()), createdById: who.userId },
  });
}

async function journal(tx: Tx, entry: { id: string; businessDate: Date; createdById: string }, narration: string, lines: GlLineInput[]) {
  await postEntry(tx, { date: entry.businessDate, refType: REF, refId: entry.id, narration: narration.slice(0, 255), userId: entry.createdById, lines });
}

async function newTag(tx: Tx) {
  const counter = await tx.counter.upsert({
    where: { key: 'wholesaler_item_tag' },
    update: { nextValue: { increment: 1 } },
    create: { key: 'wholesaler_item_tag', nextValue: 2 },
  });
  return `W-${String(counter.nextValue - 1).padStart(6, '0')}`;
}

// ───────── Receive goods ─────────

export interface GoodsLine {
  name: string;
  category: string;
  metal: MetalName;
  purityPpt: number;
  pieces: number;
  grossMg: number;
  stoneMg: number;
  touchPpt: number;
  makingPaise: bigint; // what they charge for this line
  huid?: string;
  saleMakingType?: MakingType;
  saleMakingPaise?: bigint; // what we charge the customer
}

export interface GoodsInput extends Who {
  vendorBillNo?: string;
  rateFixed: boolean;
  ratePaise: Partial<Record<MetalName, bigint>>; // rate of the day, per fine gram
  gstPaise?: bigint;
  lines: GoodsLine[];
}

export async function receiveGoods(tx: Tx, input: GoodsInput) {
  await lockWholesaler(tx, input.vendorId);
  if (!input.lines.length) throw new WholesalerError('Add at least one item.');
  const gstPaise = input.gstPaise ?? 0n;

  for (const [i, line] of input.lines.entries()) {
    if (!line.name.trim()) throw new WholesalerError(`Line ${i + 1}: give the item a name.`);
    if (!(line.grossMg > 0) || line.stoneMg < 0 || line.stoneMg >= line.grossMg) throw new WholesalerError(`Line ${i + 1}: check the weights.`);
    if (!(line.purityPpt > 0 && line.purityPpt <= 1000)) throw new WholesalerError(`Line ${i + 1}: check the purity.`);
    if (!(line.touchPpt > 0 && line.touchPpt <= 1200)) throw new WholesalerError(`Line ${i + 1}: check their touch.`);
    if (!((input.ratePaise[line.metal] ?? 0n) > 0n)) throw new WholesalerError(`Enter today's ${line.metal.toLowerCase()} rate.`);
  }

  const businessDate = new Date(input.date || todayInIndia());
  const counter = await tx.counter.upsert({
    where: { key: 'wholesaler_bill_no' },
    update: { nextValue: { increment: 1 } },
    create: { key: 'wholesaler_bill_no', nextValue: 2 },
  });
  const bill = await tx.supplierBill.create({
    data: {
      billNo: `WB-${String(counter.nextValue - 1).padStart(5, '0')}`,
      vendorId: input.vendorId,
      vendorBillNo: input.vendorBillNo?.trim().slice(0, 40) || null,
      businessDate,
      makingPaise: input.lines.reduce((n, l) => n + l.makingPaise, 0n),
      gstPaise,
      rateFixed: input.rateFixed,
      note: input.note?.slice(0, 255) || null,
      createdById: input.userId,
    },
  });

  const itemIds: string[] = [];
  const toCut: Array<{ metal: MetalName; fineMg: number }> = [];
  let gstLeft = gstPaise;

  for (const metal of ['GOLD', 'SILVER'] as const) {
    const lines = input.lines.filter((l) => l.metal === metal);
    if (!lines.length) continue;
    const rate = input.ratePaise[metal]!;
    const entry = await addEntry(tx, input, { type: 'BILL', metal, ratePaise: rate, billId: bill.id });

    let owed = 0;
    let newlyOwed = 0;
    let metalValue = 0n;
    let making = 0n;

    for (const line of lines) {
      const netMg = line.grossMg - line.stoneMg;
      const fineMg = owedFineMg(netMg, line.touchPpt);
      // Anything paid or cut in advance is used first, at the rate already agreed for it
      const advance = consume(await openLots(tx, input.vendorId, metal, 'ADVANCE'), fineMg);
      const fresh = valueAt(advance.leftMg, rate);
      const value = advance.valuePaise + fresh;
      await saveUses(tx, entry.id, advance.uses);

      const tagNo = await newTag(tx);
      const billLine = await tx.supplierBillLine.create({
        data: {
          billId: bill.id,
          itemId: '',
          tagNo,
          name: line.name.trim().slice(0, 120),
          metal: metal as Metal,
          purityPpt: line.purityPpt,
          pieces: Math.max(1, line.pieces),
          grossMg: line.grossMg,
          netMg,
          touchPpt: line.touchPpt,
          owedFineMg: fineMg,
          rateDayPaise: rate,
          makingPaise: line.makingPaise,
          costPaise: value + line.makingPaise,
        },
      });
      const item = await tx.inventoryItem.create({
        data: {
          tagNo,
          sku: tagNo,
          name: line.name.trim().slice(0, 120),
          category: line.category.trim().slice(0, 60) || 'Ornaments',
          metal: metal as Metal,
          purityPpt: line.purityPpt,
          quantity: Math.max(1, line.pieces),
          trackingMode: line.pieces > 1 ? 'COUNT' : 'UNIQUE',
          grossWeightMg: line.grossMg,
          stoneWeightMg: line.stoneMg,
          netWeightMg: netMg,
          makingType: line.saleMakingType ?? MakingType.PER_GRAM,
          makingValuePaise: line.saleMakingPaise ?? 0n,
          costPaise: value + line.makingPaise,
          preferredVendorId: input.vendorId,
          supplierBillLineId: billLine.id,
          huid: line.huid?.trim().toUpperCase() || null,
          createdById: input.userId,
        },
      });
      await tx.supplierBillLine.update({ where: { id: billLine.id }, data: { itemId: item.id } });
      if (advance.leftMg > 0) {
        await tx.supplierLot.create({
          data: { vendorId: input.vendorId, metal, side: 'OWE', fineMg: advance.leftMg, valuePaise: fresh, billLineId: billLine.id, entryId: entry.id, lotDate: businessDate },
        });
      }
      itemIds.push(item.id);
      owed += fineMg;
      newlyOwed += advance.leftMg;
      metalValue += value;
      making += line.makingPaise;
    }

    // Money owed now: their making charge, and GST once on the whole bill
    const money = making + gstLeft;
    await tx.supplierEntry.update({ where: { id: entry.id }, data: { fineMg: owed, paise: money } });
    await journal(tx, entry, `Goods received on ${bill.billNo}`, [
      dr(stockAccount(metal), metalValue + making),
      dr('1010', gstLeft),
      cr('2101', metalValue),
      cr('2001', money),
    ]);
    gstLeft = 0n;
    if (input.rateFixed && newlyOwed > 0) toCut.push({ metal, fineMg: newlyOwed });
  }

  await syncStock(tx, itemIds, { type: 'ADDED', userId: input.userId, refType: 'SUPPLIER_BILL', refId: bill.id });
  // A bill whose rate was fixed on the spot is received and cut together
  for (const c of toCut) {
    await cutRate(tx, { ...input, metal: c.metal, fineMg: c.fineMg, ratePaise: input.ratePaise[c.metal]!, billId: bill.id, note: `Rate fixed with ${bill.billNo}` });
  }
  return { billId: bill.id, billNo: bill.billNo, itemIds };
}

// ───────── Settling grams: rate cut and metal payments ─────────

export type CutOrder = 'OLDEST' | 'SOLD_FIRST';

/** Owed lots in the order grams should come off them. */
async function orderedLots(tx: Tx, vendorId: string, metal: MetalName, billId?: string, order: CutOrder = 'OLDEST') {
  const lots = await openLots(tx, vendorId, metal, 'OWE');
  const lineIds = lots.map((l) => l.billLineId).filter((id): id is string => Boolean(id));
  if (!lineIds.length || (!billId && order === 'OLDEST')) return lots;

  const lines = await tx.supplierBillLine.findMany({ where: { id: { in: lineIds } } });
  const items = await tx.inventoryItem.findMany({ where: { id: { in: lines.map((l) => l.itemId) } }, select: { id: true, netWeightMg: true, status: true } });
  const sold = new Set(
    lines.filter((l) => {
      const item = items.find((i) => i.id === l.itemId);
      return !item || item.status === ItemStatus.SOLD || item.netWeightMg < l.netMg;
    }).map((l) => l.id),
  );
  const rank = (lot: OpenLot) =>
    billId && lines.find((l) => l.id === lot.billLineId)?.billId === billId ? 0 : order === 'SOLD_FIRST' && lot.billLineId && sold.has(lot.billLineId) ? 1 : 2;
  return [...lots].sort((a, b) => rank(a) - rank(b));
}

async function settleGrams(
  tx: Tx,
  who: Who,
  args: {
    metal: MetalName;
    fineMg: number;
    totalPaise: bigint;
    creditAccount: string;
    billId?: string;
    order?: CutOrder;
    entry: Omit<Prisma.SupplierEntryUncheckedCreateInput, 'vendorId' | 'businessDate' | 'createdById' | 'metal' | 'fineMg'>;
    narration: string;
  },
) {
  const lots = await orderedLots(tx, who.vendorId, args.metal, args.billId, args.order);
  const result = settle(lots, args.fineMg, args.totalPaise);
  const entry = await addEntry(tx, who, { ...args.entry, metal: args.metal, fineMg: -args.fineMg });
  await saveUses(tx, entry.id, result.uses);
  if (result.leftMg > 0) {
    // More than was owed: held as an advance for the next goods
    await tx.supplierLot.create({
      data: { vendorId: who.vendorId, metal: args.metal, side: 'ADVANCE', fineMg: result.leftMg, valuePaise: result.advancePaise, entryId: entry.id, lotDate: entry.businessDate },
    });
  }
  await journal(tx, entry, args.narration, [
    dr('2101', result.valuePaise + result.advancePaise),
    rateResult(result.lossPaise),
    cr(args.creditAccount, args.totalPaise),
  ]);
  return { entry, lossPaise: result.lossPaise, advanceMg: result.leftMg };
}

export async function cutRate(
  tx: Tx,
  input: Who & { metal: MetalName; fineMg: number; ratePaise: bigint; billId?: string; order?: CutOrder },
) {
  await lockWholesaler(tx, input.vendorId);
  if (!(input.fineMg > 0)) throw new WholesalerError('Enter the grams to cut.');
  if (!(input.ratePaise > 0n)) throw new WholesalerError('Enter the rate agreed.');
  const total = valueAt(input.fineMg, input.ratePaise);
  return settleGrams(tx, input, {
    metal: input.metal,
    fineMg: input.fineMg,
    totalPaise: total,
    creditAccount: '2001',
    billId: input.billId,
    order: input.order,
    entry: { type: 'CUT', paise: total, ratePaise: input.ratePaise, billId: input.billId ?? null },
    narration: `Rate cut ${grams(input.fineMg)} g`,
  });
}

// ───────── Payments ─────────

const fundFor = async (tx: Tx, mode: PayMode, fundAccountId?: string) => {
  if (fundAccountId) return fundAccountId;
  const fund = await tx.fundAccount.findFirst({ where: { type: mode === 'CASH' ? 'CASH' : 'BANK', active: true } });
  return fund?.id ?? null;
};

export async function payMoney(tx: Tx, input: Who & { paise: bigint; mode: PayMode; fundAccountId?: string }) {
  const partner = await lockWholesaler(tx, input.vendorId);
  if (!(input.paise > 0n)) throw new WholesalerError('Enter the amount.');
  if (!['CASH', 'UPI', 'BANK', 'CARD'].includes(input.mode)) throw new WholesalerError('Choose cash, UPI or bank.');
  const payment = await tx.payment.create({
    data: {
      businessDate: new Date(input.date || todayInIndia()),
      refType: PayRefType.SUPPLIER,
      refId: input.vendorId,
      direction: Direction.OUT,
      flowKind: FlowKind.VENDOR_PAYMENT,
      mode: input.mode,
      amountPaise: input.paise,
      fundAccountId: await fundFor(tx, input.mode, input.fundAccountId),
      createdById: input.userId,
    },
  });
  const entry = await addEntry(tx, input, { type: 'PAY_MONEY', paise: -input.paise, paymentId: payment.id });
  await journal(tx, entry, `Paid ${partner.name}`, [dr('2001', input.paise), cr(glAccountForPayMode(input.mode), input.paise)]);
  return { entry };
}

export async function payMetal(
  tx: Tx,
  input: Who & {
    metal: MetalName; // the metal handed over
    fineMg: number;
    source: 'OLD_METAL' | 'BULLION';
    costPaise: bigint; // what that metal stands at in our stock
    against: 'GRAMS' | 'RUPEES';
    agreedRatePaise?: bigint; // for RUPEES: the rate they accept it at
    billId?: string;
    order?: CutOrder;
  },
) {
  const partner = await lockWholesaler(tx, input.vendorId);
  if (!(input.fineMg > 0)) throw new WholesalerError('Enter the fine grams given.');
  if (input.costPaise < 0n) throw new WholesalerError('The cost cannot be less than zero.');
  const account = input.source === 'OLD_METAL' ? '1008' : stockAccount(input.metal);
  const what = `${grams(input.fineMg)} g ${input.metal.toLowerCase()} given to ${partner.name}`;

  if (input.against === 'GRAMS') {
    return settleGrams(tx, input, {
      metal: input.metal,
      fineMg: input.fineMg,
      totalPaise: input.costPaise,
      creditAccount: account,
      billId: input.billId,
      order: input.order,
      entry: { type: 'PAY_METAL', source: input.source, givenMg: input.fineMg },
      narration: what,
    });
  }

  if (!((input.agreedRatePaise ?? 0n) > 0n)) throw new WholesalerError('Enter the rate they accept this metal at.');
  const agreed = valueAt(input.fineMg, input.agreedRatePaise!);
  const entry = await addEntry(tx, input, { type: 'PAY_METAL', source: input.source, givenMg: input.fineMg, paise: -agreed, ratePaise: input.agreedRatePaise });
  // Worth more than it stood at is a gain
  await journal(tx, entry, what, [dr('2001', agreed), cr(account, input.costPaise), rateResult(input.costPaise - agreed)]);
  return { entry, lossPaise: input.costPaise - agreed, advanceMg: 0 };
}

// ───────── Return goods ─────────

export async function returnGoods(tx: Tx, input: Who & { billLineId: string; ratePaise?: bigint }) {
  await lockWholesaler(tx, input.vendorId);
  const line = await tx.supplierBillLine.findUnique({ where: { id: input.billLineId }, include: { bill: true } });
  if (!line || line.bill.vendorId !== input.vendorId) throw new WholesalerError('That item is not on their bills.');
  const item = await tx.inventoryItem.findUnique({ where: { id: line.itemId } });
  const inHand = item && ['IN_STOCK', 'ON_TRAY', 'ON_HOLD', 'DAMAGED'].includes(item.status);
  if (!item || !inHand || item.netWeightMg !== line.netMg) {
    throw new WholesalerError(`"${line.name}" is not fully in stock, so it cannot be returned.`);
  }

  const metal = line.metal as MetalName;
  const own = (await openLots(tx, input.vendorId, metal, 'OWE')).filter((l) => l.billLineId === line.id);
  const fromLot = consume(own, line.owedFineMg);
  // Grams already cut come back as money at the return rate agreed
  if (fromLot.leftMg > 0 && !((input.ratePaise ?? 0n) > 0n)) {
    throw new WholesalerError(`${grams(fromLot.leftMg)} g of this item is already cut or paid. Enter the rate they take it back at.`);
  }
  const credit = fromLot.leftMg > 0 ? valueAt(fromLot.leftMg, input.ratePaise!) : 0n;
  const money = line.makingPaise + credit;
  const cost = item.costPaise ?? line.costPaise;

  const entry = await addEntry(tx, input, { type: 'RETURN', metal, fineMg: -fromLot.matchedMg, paise: -money, billId: line.billId, ratePaise: input.ratePaise ?? null });
  await saveUses(tx, entry.id, fromLot.uses);
  await journal(tx, entry, `Returned ${line.tagNo} ${line.name}`, [
    dr('2101', fromLot.valuePaise),
    dr('2001', money),
    cr(stockAccount(metal), cost),
    rateResult(cost - fromLot.valuePaise - money),
  ]);
  await tx.inventoryItem.update({ where: { id: item.id }, data: { status: ItemStatus.RETURNED_TO_VENDOR } });
  await syncStock(tx, [item.id], { type: 'REMOVED', userId: input.userId, refType: 'SUPPLIER', refId: entry.id, reason: 'Returned to wholesaler' });
  return { entry };
}

// ───────── Opening balances, discounts, charges, corrections ─────────

const ADJUST_ACCOUNT = { OPENING: '2501', DISCOUNT: '3005', CHARGE: '4006', CORRECTION: '4007' } as const;
export type AdjustKind = keyof typeof ADJUST_ACCOUNT;

export async function adjust(
  tx: Tx,
  input: Who & { kind: AdjustKind; metal?: MetalName; fineMg?: number; ratePaise?: bigint; paise?: bigint },
) {
  const partner = await lockWholesaler(tx, input.vendorId);
  const counter = ADJUST_ACCOUNT[input.kind];
  if (!counter) throw new WholesalerError('Unknown kind of adjustment.');
  const fineMg = input.fineMg ?? 0;
  const paise = input.paise ?? 0n;
  if (!fineMg && !paise) throw new WholesalerError('Enter grams or rupees.');
  if (input.kind !== 'OPENING' && !input.note?.trim()) throw new WholesalerError('Give a reason.');
  const type = input.kind === 'OPENING' ? 'OPENING' : 'ADJUST';
  const narration = `${input.kind.toLowerCase()} for ${partner.name}`;

  if (fineMg) {
    const metal = input.metal;
    if (!metal) throw new WholesalerError('Choose gold or silver.');
    if (!((input.ratePaise ?? 0n) > 0n)) throw new WholesalerError('Enter the rate to book these grams at.');
    if (fineMg > 0) {
      const advance = consume(await openLots(tx, input.vendorId, metal, 'ADVANCE'), fineMg);
      const fresh = valueAt(advance.leftMg, input.ratePaise!);
      const entry = await addEntry(tx, input, { type, metal, fineMg, ratePaise: input.ratePaise });
      await saveUses(tx, entry.id, advance.uses);
      if (advance.leftMg > 0) {
        await tx.supplierLot.create({
          data: { vendorId: input.vendorId, metal, side: 'OWE', fineMg: advance.leftMg, valuePaise: fresh, entryId: entry.id, lotDate: entry.businessDate },
        });
      }
      await journal(tx, entry, narration, [dr(counter, advance.valuePaise + fresh), cr('2101', advance.valuePaise + fresh)]);
    } else {
      await settleGrams(tx, input, {
        metal,
        fineMg: -fineMg,
        totalPaise: valueAt(-fineMg, input.ratePaise!),
        creditAccount: counter,
        entry: { type, ratePaise: input.ratePaise },
        narration,
      });
    }
  }

  if (paise) {
    const entry = await addEntry(tx, input, { type, paise });
    const amount = paise > 0n ? paise : -paise;
    await journal(tx, entry, narration, paise > 0n ? [dr(counter, amount), cr('2001', amount)] : [dr('2001', amount), cr(counter, amount)]);
  }
}

/** Money or metal that another part of the app found is owed (memo goods kept or lost). */
export async function charge(
  tx: Tx,
  input: Who & { account: string; paise?: bigint; metal?: MetalName; fineMg?: number; ratePaise?: bigint },
) {
  const partner = await tx.tradePartner.findUnique({ where: { id: input.vendorId } });
  if (!partner || partner.partnerType !== 'WHOLESALER') {
    // Older memo records may name a supplier with no wholesaler record: the books still get the money
    if (input.paise && input.paise > 0n) {
      await postEntry(tx, {
        date: new Date(input.date || todayInIndia()),
        refType: 'MEMO_CHARGE',
        refId: input.vendorId,
        narration: input.note || 'Owed to supplier',
        userId: input.userId,
        lines: [dr(input.account, input.paise), cr('2001', input.paise)],
      });
    }
    return;
  }
  await lockWholesaler(tx, input.vendorId);
  if (input.fineMg && input.metal && input.ratePaise) {
    const value = valueAt(input.fineMg, input.ratePaise);
    const entry = await addEntry(tx, input, { type: 'CHARGE', metal: input.metal, fineMg: input.fineMg, ratePaise: input.ratePaise });
    await tx.supplierLot.create({
      data: { vendorId: input.vendorId, metal: input.metal, side: 'OWE', fineMg: input.fineMg, valuePaise: value, entryId: entry.id, lotDate: entry.businessDate },
    });
    await journal(tx, entry, input.note || 'Owed to wholesaler', [dr(input.account, value), cr('2101', value)]);
  } else if (input.paise && input.paise > 0n) {
    const entry = await addEntry(tx, input, { type: 'CHARGE', paise: input.paise });
    await journal(tx, entry, input.note || 'Owed to wholesaler', [dr(input.account, input.paise), cr('2001', input.paise)]);
  }
}

// ───────── Reversal ─────────

export async function reverseEntry(tx: Tx, input: { entryId: string; userId: string; reason: string }) {
  const entry = await tx.supplierEntry.findUnique({ where: { id: input.entryId } });
  if (!entry) throw new WholesalerError('Entry not found.');
  await lockWholesaler(tx, entry.vendorId);
  if (entry.type === 'REVERSAL') throw new WholesalerError('A reversal cannot be reversed. Enter it again instead.');
  if (await tx.supplierEntry.findUnique({ where: { reversedOfId: entry.id } })) throw new WholesalerError('This entry is already reversed.');
  if (!input.reason.trim()) throw new WholesalerError('Give a reason.');

  // Nothing later may depend on the lots this entry made
  const made = await tx.supplierLot.findMany({ where: { entryId: entry.id } });
  const madeUses = await tx.supplierLotUse.groupBy({ by: ['entryId'], where: { lotId: { in: made.map((l) => l.id) } }, _sum: { fineMg: true } });
  const stillUsed = madeUses.filter((u) => u.entryId !== entry.id).reduce((n, u) => n + (u._sum.fineMg ?? 0), 0);
  if (stillUsed !== 0) {
    // Entries that were themselves reversed no longer hold anything
    const users = await tx.supplierEntry.findMany({ where: { id: { in: madeUses.map((u) => u.entryId) }, type: { not: 'REVERSAL' } } });
    const undone = await tx.supplierEntry.findMany({ where: { reversedOfId: { in: users.map((u) => u.id) } }, select: { reversedOfId: true } });
    const later = users.filter((u) => u.id !== entry.id && !undone.some((r) => r.reversedOfId === u.id));
    const list = later.map((e) => `${e.type.replace('_', ' ').toLowerCase()} of ${day(e.businessDate)}`).join(', ');
    throw new WholesalerError(`Later entries used this one. Reverse them first: ${list}.`);
  }

  // Goods on a bill go back only if none has been sold or moved on
  if (entry.type === 'BILL' && entry.billId) {
    const lines = await tx.supplierBillLine.findMany({ where: { billId: entry.billId, metal: entry.metal as Metal } });
    const items = await tx.inventoryItem.findMany({ where: { id: { in: lines.map((l) => l.itemId) } } });
    for (const line of lines) {
      const item = items.find((i) => i.id === line.itemId);
      if (!item || item.status !== ItemStatus.IN_STOCK || item.netWeightMg !== line.netMg) {
        throw new WholesalerError(`"${line.name}" has been sold or moved, so this bill cannot be reversed. Use a return or an adjustment.`);
      }
    }
    await tx.inventoryItem.updateMany({ where: { id: { in: lines.map((l) => l.itemId) } }, data: { status: ItemStatus.RETURNED_TO_VENDOR } });
    await syncStock(tx, lines.map((l) => l.itemId), { type: 'REMOVED', userId: input.userId, refType: 'SUPPLIER', refId: entry.id, reason: input.reason });
  }
  if (entry.type === 'RETURN') throw new WholesalerError('A return cannot be reversed. Receive the item again instead.');

  const reversal = await addEntry(tx, { vendorId: entry.vendorId, userId: input.userId, note: input.reason }, {
    type: 'REVERSAL',
    metal: entry.metal,
    fineMg: -entry.fineMg,
    paise: -entry.paise,
    givenMg: -entry.givenMg,
    source: entry.source,
    billId: entry.billId,
    reversedOfId: entry.id,
  });

  // Give back what it took, and empty what it made
  const uses = await tx.supplierLotUse.findMany({ where: { entryId: entry.id } });
  await saveUses(tx, reversal.id, [
    ...uses.map((u) => ({ lotId: u.lotId, fineMg: -u.fineMg, valuePaise: -u.valuePaise })),
    ...made.map((l) => ({ lotId: l.id, fineMg: l.fineMg, valuePaise: l.valuePaise })),
  ]);

  if (entry.paymentId) {
    const paid = await tx.payment.findUniqueOrThrow({ where: { id: entry.paymentId } });
    await tx.payment.create({
      data: {
        businessDate: reversal.businessDate,
        refType: paid.refType,
        refId: paid.refId,
        direction: Direction.IN,
        flowKind: paid.flowKind,
        mode: paid.mode,
        amountPaise: paid.amountPaise,
        fundAccountId: paid.fundAccountId,
        reversedOfId: paid.id,
        createdById: input.userId,
      },
    });
  }
  await reverseEntries(tx, REF, entry.id, input.userId, input.reason);
  return { entry: reversal };
}

// ───────── Reading ─────────

export interface Balance {
  goldMg: number;
  silverMg: number;
  paise: bigint;
}

export async function balances(client: Client, vendorId?: string) {
  const rows = await client.supplierEntry.groupBy({
    by: ['vendorId', 'metal'],
    where: vendorId ? { vendorId } : undefined,
    _sum: { fineMg: true, paise: true },
  });
  const out = new Map<string, Balance>();
  for (const r of rows) {
    const b = out.get(r.vendorId) ?? { goldMg: 0, silverMg: 0, paise: 0n };
    if (r.metal === 'GOLD') b.goldMg += r._sum.fineMg ?? 0;
    if (r.metal === 'SILVER') b.silverMg += r._sum.fineMg ?? 0;
    b.paise += r._sum.paise ?? 0n;
    out.set(r.vendorId, b);
  }
  return out;
}

/** Bill lines with their open grams, and how much of what was sold is not yet covered. */
export async function billLines(client: Client, vendorId: string) {
  const bills = await client.supplierBill.findMany({ where: { vendorId }, include: { lines: true }, orderBy: [{ businessDate: 'desc' }, { createdAt: 'desc' }] });
  const lines = bills.flatMap((b) => b.lines);
  const open = new Map<string, number>();
  for (const metal of ['GOLD', 'SILVER'] as const) {
    for (const lot of await openLots(client, vendorId, metal, 'OWE')) {
      if (lot.billLineId) open.set(lot.billLineId, (open.get(lot.billLineId) ?? 0) + lot.openMg);
    }
  }
  const items = await client.inventoryItem.findMany({ where: { id: { in: lines.map((l) => l.itemId) } }, select: { id: true, status: true, netWeightMg: true } });
  return bills.map((b) => ({
    ...b,
    lines: b.lines.map((l) => {
      const item = items.find((i) => i.id === l.itemId);
      // Gone from stock because it went back to them is not a sale
      const returned = item?.status === 'RETURNED_TO_VENDOR';
      const onHand = returned ? l.netMg : !item || item.status === 'SOLD' ? 0 : item.netWeightMg;
      const openMg = open.get(l.id) ?? 0;
      return {
        ...l,
        status: item?.status ?? 'REMOVED',
        openMg,
        uncoveredMg: uncoveredSoldMg({ owedMg: l.owedFineMg, receivedNetMg: l.netMg, onHandNetMg: onHand, openMg }),
      };
    }),
  }));
}

/** The books must agree with the entries. Returns what does not. */
export async function healthCheck(client: Client) {
  const problems: string[] = [];
  const account = async (code: string, refs?: string[]) => {
    const sum = await client.glLine.aggregate({
      where: { account: { code }, ...(refs ? { journal: { refType: { in: refs } } } : {}) },
      _sum: { creditPaise: true, debitPaise: true },
    });
    return (sum._sum.creditPaise ?? 0n) - (sum._sum.debitPaise ?? 0n);
  };

  const [lots, uses, entries] = await Promise.all([
    client.supplierLot.findMany(),
    client.supplierLotUse.groupBy({ by: ['lotId'], _sum: { fineMg: true, valuePaise: true } }),
    client.supplierEntry.findMany({ select: { vendorId: true, metal: true, fineMg: true, paise: true } }),
  ]);
  let carried = 0n;
  const held = new Map<string, number>();
  for (const lot of lots) {
    const u = uses.find((x) => x.lotId === lot.id)?._sum;
    const mg = lot.fineMg - (u?.fineMg ?? 0);
    const value = lot.valuePaise - (u?.valuePaise ?? 0n);
    const sign = lot.side === 'OWE' ? 1 : -1;
    carried += lot.side === 'OWE' ? value : -value;
    held.set(`${lot.vendorId}|${lot.metal}`, (held.get(`${lot.vendorId}|${lot.metal}`) ?? 0) + sign * mg);
  }
  const owed = new Map<string, number>();
  for (const e of entries) if (e.metal) owed.set(`${e.vendorId}|${e.metal}`, (owed.get(`${e.vendorId}|${e.metal}`) ?? 0) + e.fineMg);
  for (const key of new Set([...held.keys(), ...owed.keys()])) {
    if ((held.get(key) ?? 0) !== (owed.get(key) ?? 0)) problems.push(`Grams do not agree for ${key.replace('|', ' ')}.`);
  }
  if ((await account('2101')) !== carried) problems.push('Metal payable in the books does not match the open grams.');
  const money = entries.reduce((n, e) => n + e.paise, 0n);
  if ((await account('2001', [REF, `${REF}_REV`])) !== money) problems.push('Money payable in the books does not match the wholesaler entries.');
  return problems;
}

/**
 * What metal we hand over stands at when no figure is typed: the average paid for the old
 * metal in the locker, or today's rate for bullion.
 */
export async function valueFor(client: Client, metal: MetalName, source: 'OLD_METAL' | 'BULLION', fineMg: number) {
  if (source === 'OLD_METAL') {
    const locker = await client.oldGoldItem.aggregate({
      where: { metal: metal as Metal, status: 'IN_SCRAP_LOCKER' },
      _sum: { agreedPricePaise: true, fineWeightMg: true },
    });
    const mg = locker._sum.fineWeightMg ?? 0;
    if (mg > 0) return ((locker._sum.agreedPricePaise ?? 0n) * BigInt(fineMg)) / BigInt(mg);
  }
  const rate = await client.rateSnapshot.findFirst({ orderBy: { effectiveAt: 'desc' } });
  const perGram = metal === 'GOLD' ? rate?.gold24Paise : rate?.silver999Paise;
  if (!perGram) throw new WholesalerError('Type what this metal cost you, or enter today’s rate first.');
  return valueAt(fineMg, perGram);
}
