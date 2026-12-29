// Implements: FR-INV-13 | Doc: docs/plans/2026-12-29-part1b-wholesaler-scenarios-and-wiring.md §2 (B8, B9)
// An item on a sales bill or a wholesaler bill is part of the records. It cannot be deleted,
// and its weight or purity changes only with a reason.
import { db } from '@/server/db';

/** Names of the items, among these, that are on a bill. */
export async function billedItems(itemIds: string[]) {
  const [sold, items] = await Promise.all([
    db.saleItem.findMany({ where: { inventoryItemId: { in: itemIds } }, select: { inventoryItemId: true } }),
    db.inventoryItem.findMany({ where: { id: { in: itemIds } }, select: { id: true, name: true, tagNo: true, supplierBillLineId: true } }),
  ]);
  const onSale = new Set(sold.map((s) => s.inventoryItemId));
  return items.filter((i) => i.supplierBillLineId || onSale.has(i.id)).map((i) => ({ id: i.id, label: `${i.name} (${i.tagNo})` }));
}

interface Figures {
  metal: string;
  purityPpt: number;
  grossWeightMg: number;
  stoneWeightMg: number;
  netWeightMg: number;
  costPaise: bigint | null;
  status: string;
}

const FINAL = ['SOLD', 'RETURNED_TO_VENDOR'];

/** Why an edit must be refused, or null when it may go ahead. */
export async function editRefusal(itemId: string, was: Figures, next: Figures, reason?: string) {
  if (was.status !== next.status && (FINAL.includes(was.status) || FINAL.includes(next.status))) {
    return 'Selling and returning are done by a bill or a return, not by editing the item.';
  }
  if ((await billedItems([itemId])).length === 0) return null;
  if (was.costPaise !== next.costPaise) return 'The cost of this item comes from its bill and cannot be typed over.';
  const changed =
    was.metal !== next.metal ||
    was.purityPpt !== next.purityPpt ||
    was.grossWeightMg !== next.grossWeightMg ||
    was.stoneWeightMg !== next.stoneWeightMg ||
    was.netWeightMg !== next.netWeightMg;
  return changed && !reason?.trim() ? 'This item is on a bill. Give a reason for changing its weight or purity.' : null;
}
