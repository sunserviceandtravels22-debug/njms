// Implements: FR-INV-05 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §4
// The stock movement ledger. After any change to items, syncStock writes the difference between
// what the item now holds and what the ledger says it held, so the ledger always adds up to stock.
import { ItemOwnership, Metal, Prisma } from '@prisma/client';
import { db } from '@/server/db';
import { NO_STOCK, onHand, type StockFigure } from '@/domain/inventory/stockState';
import { todayInIndia } from '@/server/services/dayClose';

export type StockType =
  | 'OPENING'
  | 'ADDED'
  | 'SALE'
  | 'SALE_RETURN'
  | 'SALE_CANCEL'
  | 'EXCHANGE'
  | 'MEMO_IN'
  | 'MEMO_RETURN'
  | 'LOSS'
  | 'HALLMARK'
  | 'ADJUSTMENT'
  | 'REMOVED';

export interface StockMeta {
  type: StockType;
  userId: string;
  refType?: string;
  refId?: string;
  reason?: string;
}

type Client = Prisma.TransactionClient | typeof db;

interface Bucket {
  ownership: ItemOwnership;
  metal: Metal;
  purityPpt: number;
  category: string;
}

const bucketKey = (b: Bucket) => `${b.ownership}|${b.metal}|${b.purityPpt}|${b.category}`;

export async function syncStock(client: Client, itemIds: Array<string | null | undefined>, meta: StockMeta) {
  const ids = [...new Set(itemIds.filter((id): id is string => Boolean(id)))];
  if (ids.length === 0) return;

  const items = await client.inventoryItem.findMany({ where: { id: { in: ids } } });
  const sums = await client.stockMovement.groupBy({
    by: ['itemId', 'ownership', 'metal', 'purityPpt', 'category'],
    where: { itemId: { in: ids } },
    _sum: { pieces: true, grossMg: true, netMg: true, fineMg: true },
  });
  const businessDate = new Date(todayInIndia());

  for (const id of ids) {
    const item = items.find((i) => i.id === id);
    const held = new Map<string, Bucket & StockFigure>();
    for (const s of sums.filter((s) => s.itemId === id)) {
      held.set(bucketKey(s), {
        ownership: s.ownership,
        metal: s.metal,
        purityPpt: s.purityPpt,
        category: s.category,
        pieces: s._sum.pieces ?? 0,
        grossMg: s._sum.grossMg ?? 0,
        netMg: s._sum.netMg ?? 0,
        fineMg: s._sum.fineMg ?? 0,
      });
    }

    const current = item ? bucketKey(item) : null;
    if (item && !held.has(current!)) {
      const { ownership, metal, purityPpt, category } = item;
      held.set(current!, { ownership, metal, purityPpt, category, ...NO_STOCK });
    }
    if (held.size === 0) continue;

    // A removed item keeps the tag and name of its last movement
    const label = item ?? (await client.stockMovement.findFirst({ where: { itemId: id }, orderBy: { createdAt: 'desc' } }))!;

    for (const [key, was] of held) {
      const now = item && key === current ? onHand(item) : NO_STOCK;
      const change = {
        pieces: now.pieces - was.pieces,
        grossMg: now.grossMg - was.grossMg,
        netMg: now.netMg - was.netMg,
        fineMg: now.fineMg - was.fineMg,
      };
      if (!change.pieces && !change.grossMg && !change.netMg && !change.fineMg) continue;
      await client.stockMovement.create({
        data: {
          itemId: id,
          tagNo: label.tagNo,
          name: label.name,
          metal: was.metal,
          purityPpt: was.purityPpt,
          category: was.category,
          ownership: was.ownership,
          type: meta.type,
          ...change,
          refType: meta.refType,
          refId: meta.refId,
          reason: meta.reason?.slice(0, 255),
          businessDate,
          byUserId: meta.userId,
        },
      });
    }
  }
}
