// Implements: FR-INV-02, FR-ACC-01 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §7
// Pieces coming into stock: tags, records, the stock ledger and the accounts, in one place.
// Stock that was never entered in the accounts would go negative as soon as it was sold.
import { Direction, FlowKind, ItemStatus, MakingType, Metal, PayMode, PayRefType, type InventoryItem, type Prisma } from '@prisma/client';
import { sourceByKey, type Piece, type SourceKey } from '@/domain/inventory/intake';
import { todayInIndia } from '@/domain/dates';
import { isLotCategory, shopRulesFrom } from '@/domain/settings/shopRules';
import { postEntry } from '@/server/services/accounting';
import { syncStock } from '@/server/services/stockLedger';
import { putThings } from '@/server/services/places';

type Tx = Prisma.TransactionClient;

const stockAccount = (metal: Metal | string) => (metal === 'SILVER' ? '1004' : '1003');
const moneyAccountFor = (mode: string) => (mode === 'CASH' ? '1001' : '1002');
const MONEY = ['1001', '1002'];
const INTAKE = ['STOCK_IN', 'STOCK_COST', 'STOCK_OUT'];

/** Running tag numbers, so no two pieces can be given the same one. */
export async function nextTags(tx: Tx, count: number) {
  const tags: string[] = [];
  while (tags.length < count) {
    const need = count - tags.length;
    const counter = await tx.counter.upsert({
      where: { key: 'stock_tag' },
      update: { nextValue: { increment: need } },
      create: { key: 'stock_tag', nextValue: need + 1 },
    });
    const first = counter.nextValue - need;
    const wanted = Array.from({ length: need }, (_, i) => `NJ-${String(first + i).padStart(6, '0')}`);
    const taken = new Set((await tx.inventoryItem.findMany({ where: { tagNo: { in: wanted } }, select: { tagNo: true } })).map((t) => t.tagNo));
    tags.push(...wanted.filter((t) => !taken.has(t)));
  }
  return tags;
}

export interface IntakeInput {
  pieces: (Piece & { tagNo?: string; sku?: string; extra?: Partial<Prisma.InventoryItemUncheckedCreateInput> })[];
  source: SourceKey;
  mode?: string; // for PAID
  userId: string;
  refType: string;
  batchId: string;
  placeId?: string | null; // the dabba or tray they went into
}

export async function takeIntoStock(tx: Tx, input: IntakeInput) {
  const source = sourceByKey(input.source);
  if (!source) throw new Error('Choose where the stock came from');
  const mode = (['CASH', 'UPI', 'BANK'].includes(input.mode ?? '') ? input.mode : 'CASH') as PayMode;

  const ruleRow = await tx.setting.findUnique({ where: { key: 'shop.rules' } });
  const rules = shopRulesFrom({ 'shop.rules': ruleRow?.value });
  const tags = await nextTags(tx, input.pieces.filter((p) => !p.tagNo).length);

  const items: InventoryItem[] = [];
  for (const p of input.pieces) {
    const tagNo = p.tagNo || tags.shift()!;
    items.push(
      await tx.inventoryItem.create({
        data: {
          tagNo,
          sku: p.sku || tagNo,
          name: p.name,
          metal: p.metal === 'SILVER' ? Metal.SILVER : Metal.GOLD,
          purityPpt: p.purityPpt,
          category: p.category,
          quantity: p.quantity,
          trackingMode: isLotCategory(rules, p.category) ? 'BULK_WEIGHT' : p.quantity > 1 ? 'COUNT' : 'UNIQUE',
          grossWeightMg: p.grossMg,
          stoneWeightMg: p.stoneMg,
          netWeightMg: p.netMg,
          makingType: p.makingType as MakingType,
          makingValuePaise: p.makingPaise,
          costPaise: p.costPaise,
          huid: p.huid,
          status: ItemStatus.IN_STOCK,
          createdById: input.userId,
          ...p.extra,
        },
      }),
    );
  }
  await syncStock(tx, items.map((i) => i.id), { type: input.source === 'OPENING' ? 'OPENING' : 'ADDED', userId: input.userId, refType: input.refType, refId: input.batchId });

  const costed = items.filter((i) => (i.costPaise ?? 0n) > 0n && i.ownership === 'OWNED');
  const counter = source.account ?? moneyAccountFor(mode);
  for (const item of costed) {
    await postEntry(tx, {
      date: new Date(todayInIndia()),
      refType: 'STOCK_IN',
      refId: item.id,
      narration: `${item.tagNo} into stock: ${source.label.toLowerCase()}`,
      userId: input.userId,
      lines: [
        { accountCode: stockAccount(item.metal), debitPaise: item.costPaise!, creditPaise: 0n },
        { accountCode: counter, debitPaise: 0n, creditPaise: item.costPaise! },
      ],
    });
  }

  const paid = costed.reduce((n, i) => n + i.costPaise!, 0n);
  if (input.source === 'PAID' && paid > 0n) {
    await stockCash(tx, { direction: Direction.OUT, mode, amountPaise: paid, refId: input.batchId, userId: input.userId, note: `${costed.length} piece(s) bought for stock` });
  }
  if (input.placeId) {
    await putThings(tx, { toId: input.placeId, itemIds: items.map((i) => i.id), userId: input.userId, how: 'INTAKE', setHome: true });
  }
  return items;
}

const stockCash = (tx: Tx, c: { direction: Direction; mode: PayMode; amountPaise: bigint; refId: string; userId: string; note: string }) =>
  tx.payment.create({
    data: {
      businessDate: new Date(todayInIndia()),
      refType: PayRefType.EXPENSE,
      refId: c.refId.slice(0, 40),
      direction: c.direction,
      flowKind: FlowKind.VENDOR_PAYMENT,
      mode: c.mode,
      amountPaise: c.amountPaise,
      purpose: 'STOCK',
      note: c.note,
      createdById: c.userId,
    },
  });

/** What the accounts hold for one item, by account: debit positive. */
async function booked(tx: Tx, itemId: string) {
  const lines = await tx.glLine.findMany({
    where: { journal: { refId: itemId, refType: { in: INTAKE } } },
    include: { account: true },
  });
  const by = new Map<string, bigint>();
  for (const l of lines) by.set(l.account.code, (by.get(l.account.code) ?? 0n) + l.debitPaise - l.creditPaise);
  return by;
}

/** A corrected cost moves the stock account by the difference. */
export async function restateCost(tx: Tx, item: InventoryItem, userId: string) {
  if (item.ownership !== 'OWNED') return;
  const held = await booked(tx, item.id);
  const account = stockAccount(item.metal);
  const stockNow = (held.get('1003') ?? 0n) + (held.get('1004') ?? 0n);
  const want = item.costPaise ?? 0n;
  const delta = want - stockNow;
  if (delta === 0n) return;
  const money = MONEY.find((code) => (held.get(code) ?? 0n) !== 0n);
  const counter = money ?? [...held.keys()].find((code) => code !== '1003' && code !== '1004') ?? '2501';
  const up = delta > 0n;
  const amount = up ? delta : -delta;
  await postEntry(tx, {
    date: new Date(todayInIndia()),
    refType: 'STOCK_COST',
    refId: item.id,
    narration: `Cost of ${item.tagNo} corrected`,
    userId,
    lines: [
      { accountCode: up ? account : counter, debitPaise: amount, creditPaise: 0n },
      { accountCode: up ? counter : account, debitPaise: 0n, creditPaise: amount },
    ],
  });
  if (money) {
    await stockCash(tx, { direction: up ? Direction.OUT : Direction.IN, mode: money === '1001' ? PayMode.CASH : PayMode.BANK, amountPaise: amount, refId: item.id, userId, note: `Cost of ${item.tagNo} corrected` });
  }
}

/** Added by mistake: take its cost back out of the accounts, and any money paid for it. */
export async function undoIntake(tx: Tx, item: InventoryItem, userId: string) {
  const held = await booked(tx, item.id);
  const lines = [...held]
    .filter(([, v]) => v !== 0n)
    .map(([accountCode, v]) => ({ accountCode, debitPaise: v < 0n ? -v : 0n, creditPaise: v > 0n ? v : 0n }));
  if (!lines.length) return;
  await postEntry(tx, { date: new Date(todayInIndia()), refType: 'STOCK_OUT', refId: item.id, narration: `${item.tagNo} removed from stock`, userId, lines });
  for (const code of MONEY) {
    const paid = -(held.get(code) ?? 0n);
    if (paid > 0n) {
      await stockCash(tx, { direction: Direction.IN, mode: code === '1001' ? PayMode.CASH : PayMode.BANK, amountPaise: paid, refId: item.id, userId, note: `${item.tagNo} removed from stock` });
    }
  }
}

/** A piece that cannot be found. It leaves stock and its cost becomes a loss. */
export async function markMissing(tx: Tx, item: InventoryItem, userId: string, reason: string) {
  await tx.inventoryItem.update({ where: { id: item.id }, data: { status: ItemStatus.LOST } });
  await syncStock(tx, [item.id], { type: 'LOSS', userId, refType: 'INVENTORY', refId: item.id, reason });
  if (item.ownership === 'OWNED' && (item.costPaise ?? 0n) > 0n) {
    await postEntry(tx, {
      date: new Date(todayInIndia()),
      refType: 'STOCK_LOSS',
      refId: item.id,
      narration: `${item.tagNo} missing: ${reason}`,
      userId,
      lines: [
        { accountCode: '4002', debitPaise: item.costPaise!, creditPaise: 0n },
        { accountCode: stockAccount(item.metal), debitPaise: 0n, creditPaise: item.costPaise! },
      ],
    });
  }
}
