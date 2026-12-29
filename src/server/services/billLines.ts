// Implements: FR-POS-01 | Screen: S-30 | Doc: docs/plans/2026-12-29-part1-wholesaler-metal-billing-plan.md §7
// Every gold or silver line on a bill must be a piece from stock. What it is made of comes
// from stock, not from the screen.
import type { InventoryItem, Prisma } from '@prisma/client';
import { db } from '@/server/db';
import { WEIGHT_TOLERANCE_MG } from '@/domain/inventory/stockState';

type Client = Prisma.TransactionClient | typeof db;

export class BillLineError extends Error {}

interface ScreenLine {
  inventoryItemId?: string | null;
  name?: string;
  grossWeightMg?: number;
  tareWeightMg?: number;
  stoneWeightMg?: number;
  weightReason?: string;
}

export type StockLine<T> = T & {
  inventoryItemId: string;
  tagNo: string;
  metal: 'GOLD' | 'SILVER';
  purityPpt: number;
  huid?: string;
};

const grams = (mg: number) => (mg / 1000).toFixed(3);

const isLot = (item: InventoryItem) => item.trackingMode !== 'UNIQUE' || item.quantity > 1;

export async function stockLines<T extends ScreenLine>(client: Client, lines: T[]): Promise<Array<StockLine<T>>> {
  const ids = lines.map((l) => l.inventoryItemId).filter((id): id is string => Boolean(id));
  const items = new Map((await client.inventoryItem.findMany({ where: { id: { in: ids } } })).map((i) => [i.id, i]));
  const seen = new Set<string>();

  return lines.map((line, index) => {
    const label = line.name || `Item ${index + 1}`;
    const item = line.inventoryItemId ? items.get(line.inventoryItemId) : undefined;
    if (!item) throw new BillLineError(`"${label}" is not a stock item. Add it to stock first, then bill it.`);
    if (item.metal !== 'GOLD' && item.metal !== 'SILVER') throw new BillLineError(`"${item.name}" is not gold or silver.`);

    if (!isLot(item)) {
      if (seen.has(item.id)) throw new BillLineError(`"${item.name}" is on this bill twice.`);
      seen.add(item.id);
      const billed = Math.round(Number(line.grossWeightMg) || 0) - Math.round(Number(line.tareWeightMg) || 0) - Math.round(Number(line.stoneWeightMg) || 0);
      if (item.netWeightMg - billed > WEIGHT_TOLERANCE_MG && !line.weightReason?.trim()) {
        throw new BillLineError(
          `"${item.name}" weighs ${grams(item.netWeightMg)} g in stock but ${grams(billed)} g on the bill. Weigh it again, or give a reason.`,
        );
      }
    }

    return {
      ...line,
      inventoryItemId: item.id,
      tagNo: item.tagNo,
      metal: item.metal,
      purityPpt: item.purityPpt,
      huid: item.huid ?? undefined,
    };
  });
}
