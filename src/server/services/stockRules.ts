// Implements: FR-SET-01 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §3
// Rules the owner switches on for stock entry.
import { db } from '@/server/db';

export async function costRequired() {
  const row = await db.setting.findUnique({ where: { key: 'stock.requireCost' } });
  return row?.value === true;
}
