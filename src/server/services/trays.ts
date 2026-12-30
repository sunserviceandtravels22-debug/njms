// Implements: FR-INV-14 | Screen: S-224 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §8
import { placeTree } from '@/server/services/places';
import { shouldWeigh, within } from '@/domain/places/places';
import { ItemStatus, type Metal, type Prisma } from '@prisma/client';
import { db } from '@/server/db';
import { assignToTrays, expectedMg, type TrayDef } from '@/domain/inventory/tray';
import { shopRulesFrom } from '@/domain/settings/shopRules';
import { todayInIndia } from '@/domain/dates';

type Client = Prisma.TransactionClient | typeof db;

export const categoriesOf = (stored: string): string[] => {
  try {
    const list = JSON.parse(stored);
    return Array.isArray(list) ? list.map(String) : [];
  } catch {
    return [];
  }
};

export async function tolerances(client: Client = db) {
  const row = await client.setting.findUnique({ where: { key: 'shop.rules' } });
  const rules = shopRulesFrom({ 'shop.rules': row?.value });
  return { GOLD: Math.round(rules.trayGoldToleranceGrams * 1000), SILVER: Math.round(rules.traySilverToleranceGrams * 1000) };
}

/** The trays as they stand now: what is in each and what it should weigh. */
export async function trayState(client: Client = db) {
  const [trays, items] = await Promise.all([
    client.tray.findMany({ where: { active: true }, orderBy: [{ createdAt: 'asc' }, { name: 'asc' }] }),
    client.inventoryItem.findMany({
      // Everything physically on the premises and on display
      where: { status: { in: [ItemStatus.IN_STOCK, ItemStatus.ON_HOLD, ItemStatus.ON_TRAY, ItemStatus.RESERVED_ORDER] } },
      select: { id: true, tagNo: true, name: true, metal: true, category: true, purityPpt: true, grossWeightMg: true, ownership: true, quantity: true, placeId: true },
      orderBy: { tagNo: 'asc' },
    }),
  ]);
  const tree = await placeTree(client);
  const defs: TrayDef[] = trays.map((t) => ({ id: t.id, metal: t.metal, categories: categoriesOf(t.categories), purityPpt: t.purityPpt, tareMg: t.tareMg }));
  // Pieces with a recorded place are where the record says; only the rest are guessed by category
  const { inTray, loose } = assignToTrays(defs.filter((_, i) => !trays[i].placeId), items.filter((i) => !i.placeId));
  trays.forEach((tray, index) => {
    if (!tray.placeId || !tree.has(tray.placeId)) return;
    const inside = new Set(within(tree, tray.placeId));
    inTray.set(
      tray.id,
      items.filter((i) => i.placeId && inside.has(i.placeId)),
    );
    // The boxes and pouches inside weigh something too
    defs[index].tareMg = shouldWeigh(tree, tray.placeId, []);
  });
  return { trays, defs, inTray, loose };
}

export async function recordCount(tx: Prisma.TransactionClient, input: { trayId: string; scaleMg: number; userId: string }) {
  const { defs, inTray, trays } = await trayState(tx);
  const def = defs.find((d) => d.id === input.trayId);
  if (!def) throw new Error('Tray not found');
  const items = inTray.get(def.id)!;
  const expected = expectedMg(def, items);
  const count = await tx.trayCount.create({
    data: {
      trayId: def.id,
      businessDate: new Date(todayInIndia()),
      scaleMg: input.scaleMg,
      expectedMg: expected,
      tareMg: def.tareMg,
      pieces: items.reduce((n, i) => n + Math.max(1, i.quantity), 0),
      // The list as it was at the moment of weighing
      itemIds: JSON.stringify(items.map((i) => i.id)),
      status: 'COUNTED',
      createdById: input.userId,
    },
  });
  return { count, tray: trays.find((t) => t.id === def.id)!, metal: def.metal as Metal };
}
