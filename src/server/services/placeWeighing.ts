// Implements: FR-INV-08 | Screen: S-27 | Doc: docs/plans/2026-12-30-part10d-stock-places.md §4.5
// Weighing a closed dabba or tray against what is recorded inside it.
import type { Prisma } from '@prisma/client';
import { todayInIndia } from '@/domain/dates';
import { judge } from '@/domain/inventory/tray';
import { shouldWeigh, within } from '@/domain/places/places';
import { writeLog } from '@/server/services/activityLog';
import { IN_KEEPING, PlaceError, placeTree } from '@/server/services/places';
import { tolerances } from '@/server/services/trays';

export async function weighPlace(tx: Prisma.TransactionClient, input: { placeId: string; scaleMg: number; userId: string }) {
  const tree = await placeTree(tx);
  const place = tree.get(input.placeId);
  if (!place) throw new PlaceError('Place not found', 404);
  const inside = within(tree, place.id);
  const [items, packets, allow] = await Promise.all([
    tx.inventoryItem.findMany({ where: { placeId: { in: inside }, status: { in: IN_KEEPING } } }),
    tx.girviItem.findMany({ where: { locationId: { in: inside }, isReleased: false, girviLoan: { handoverState: { not: 'SETTLED' } } } }),
    tolerances(tx),
  ]);
  const pieces = [
    ...items.map((i) => ({ placeId: i.placeId, grossWeightMg: i.grossWeightMg, label: i.tagNo })),
    ...packets.map((p) => ({ placeId: p.locationId, grossWeightMg: p.grossWeightMg, label: p.ornamentType })),
  ];
  const expected = shouldWeigh(tree, place.id, pieces);
  const metal = (place.holdsMetal ?? items[0]?.metal ?? 'GOLD') as 'GOLD' | 'SILVER';
  const result = judge(input.scaleMg, expected, allow[metal]);
  // Pieces whose own weight would explain the shortfall: the first places to look
  const likely =
    result.differenceMg < -allow[metal] ? pieces.filter((p) => Math.abs(p.grossWeightMg + result.differenceMg) <= allow[metal]).map((p) => p.label) : [];

  // A dabba of shop stock is also kept as a weighed tray, so differences raise the usual alert
  if (items.length && !packets.length) {
    const tray = await tx.tray.upsert({
      where: { placeId: place.id },
      update: { active: true },
      create: { placeId: place.id, name: `${place.code ?? ''} ${place.name}`.trim().slice(0, 60), metal, categories: '[]', tareMg: place.emptyWeightMg },
    });
    await tx.trayCount.create({
      data: {
        trayId: tray.id,
        businessDate: new Date(todayInIndia()),
        scaleMg: input.scaleMg,
        expectedMg: expected,
        tareMg: place.emptyWeightMg,
        pieces: items.reduce((n, i) => n + Math.max(1, i.quantity), 0),
        itemIds: JSON.stringify(items.map((i) => i.id)),
        createdById: input.userId,
      },
    });
  }
  await tx.placeMove.create({
    data: { kind: 'PLACE', entityId: place.id, fromId: place.parentId, toId: place.parentId, how: 'WEIGH', byUserId: input.userId, note: `weighed ${input.scaleMg / 1000} g, should be ${expected / 1000} g` },
  });
  if (result.verdict !== 'MATCHES') {
    await writeLog({ tx, userId: input.userId, module: 'INVENTORY', entityType: 'PLACE', entityId: place.id, action: 'PLACE_WEIGHT_DIFFERS', severity: 'WARN', after: { place: place.code, scaleGrams: input.scaleMg / 1000, expectedGrams: expected / 1000 } });
  }
  return { ...result, likely };
}
