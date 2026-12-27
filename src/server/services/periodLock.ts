import { db } from '@/server/db';
import { Prisma } from '@prisma/client';

export interface PeriodLockConfig {
  closedThroughDate?: string | null; // YYYY-MM-DD (any date <= this is locked)
  lockedMonths?: string[];           // e.g. ["2026-11"]
  lockedYears?: string[];            // e.g. ["2025-26"]
}

const SETTING_KEY = 'accounting.periodLocks';

export async function getPeriodLockConfig(
  tx?: Prisma.TransactionClient
): Promise<PeriodLockConfig> {
  const client = (tx ?? db) as typeof db;
  const row = await client.setting.findUnique({ where: { key: SETTING_KEY } });
  if (!row || typeof row.value !== 'object' || row.value === null) {
    return { closedThroughDate: null, lockedMonths: [], lockedYears: [] };
  }
  const val = row.value as Record<string, unknown>;
  return {
    closedThroughDate: typeof val.closedThroughDate === 'string' ? val.closedThroughDate : null,
    lockedMonths: Array.isArray(val.lockedMonths) ? (val.lockedMonths as string[]) : [],
    lockedYears: Array.isArray(val.lockedYears) ? (val.lockedYears as string[]) : [],
  };
}

export async function isDateLocked(
  businessDate: Date | string,
  tx?: Prisma.TransactionClient
): Promise<{ locked: boolean; reason?: string }> {
  const cfg = await getPeriodLockConfig(tx);
  const dateStr =
    typeof businessDate === 'string'
      ? businessDate.slice(0, 10)
      : businessDate.toISOString().slice(0, 10);
  const monthStr = dateStr.slice(0, 7); // YYYY-MM

  if (cfg.closedThroughDate && dateStr <= cfg.closedThroughDate) {
    return {
      locked: true,
      reason: `Period locked through ${cfg.closedThroughDate}. Owner PIN override required to post or edit on ${dateStr}.`,
    };
  }

  if (cfg.lockedMonths?.includes(monthStr)) {
    return {
      locked: true,
      reason: `Month ${monthStr} is closed and locked. Post corrections in the open month or unlock with Owner PIN.`,
    };
  }

  return { locked: false };
}

export async function assertPeriodOpen(
  businessDate: Date | string,
  options: { tx?: Prisma.TransactionClient; allowOwnerOverride?: boolean } = {}
): Promise<void> {
  if (options.allowOwnerOverride) return;
  const check = await isDateLocked(businessDate, options.tx);
  if (check.locked) {
    throw new Error(`PERIOD_LOCKED: ${check.reason}`);
  }
}
