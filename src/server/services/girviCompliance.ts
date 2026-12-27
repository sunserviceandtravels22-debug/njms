import { db } from '@/server/db';
import { Prisma } from '@prisma/client';

export interface GirviPolicySettings {
  cashLimitPaise: bigint;
  strictCashBlock: boolean;
  defaultLtvPct: number;
  noticeWaitDays: number;
}

export async function getGirviPolicySettings(
  tx?: Prisma.TransactionClient,
): Promise<GirviPolicySettings> {
  const client = tx ?? db;
  const rows = await client.setting.findMany({
    where: {
      key: {
        in: [
          'girvi.cashLimitPaise',
          'girvi.strictCashBlock',
          'girvi.defaultLtvPct',
          'girvi.noticeWaitDays',
        ],
      },
    },
  });

  const map = new Map<string, unknown>(rows.map((r) => [r.key, r.value]));
  const rawCashLimit = map.get('girvi.cashLimitPaise');
  const cashLimitPaise =
    typeof rawCashLimit === 'number' || typeof rawCashLimit === 'string'
      ? BigInt(rawCashLimit)
      : 2000000n; // ₹20,000 Income-tax Act 2025 s.185/188 default threshold

  return {
    cashLimitPaise,
    strictCashBlock: Boolean(map.get('girvi.strictCashBlock') ?? false),
    defaultLtvPct: Number(map.get('girvi.defaultLtvPct') ?? 75),
    noticeWaitDays: Number(map.get('girvi.noticeWaitDays') ?? 14),
  };
}

export function glAccountForPayMode(mode?: string | null): string {
  const m = (mode || 'CASH').toUpperCase();
  if (m === 'BANK') return '1002';
  if (m === 'UPI' || m === 'CARD') return '1009';
  return '1001';
}

export interface ActiveVendorHold {
  repledgeLoanId: string;
  repledgeLoanNo: string;
  vendorId: string;
  linkId: string;
  recallStatus: string | null;
}

/**
 * Checks whether a Girvi loan (or specific itemIds) is currently held with an external vendor.
 * Customer handover/release must be blocked until returned & verified in shop.
 */
export async function findActiveVendorHolds(
  girviId: string,
  itemIds?: string[],
  tx?: Prisma.TransactionClient,
): Promise<ActiveVendorHold[]> {
  const client = tx ?? db;
  const links = await client.repledgeLink.findMany({
    where: {
      girviId,
      returnedOn: null,
      status: { in: ['PLANNED', 'SENT', 'ACTIVE'] },
      loan: {
        status: { in: ['PLANNED', 'ACTIVE', 'PARTIAL'] },
      },
    },
    include: {
      loan: true,
    },
  });

  return links
    .filter((link) => {
      if (!itemIds || itemIds.length === 0) return true;
      const linkedItemIds = Array.isArray(link.itemIds) ? (link.itemIds as string[]) : [];
      if (linkedItemIds.length === 0) return true;
      return itemIds.some((id) => linkedItemIds.includes(id));
    })
    .map((link) => ({
      repledgeLoanId: link.loanId,
      repledgeLoanNo: link.loan.loanNo,
      vendorId: link.loan.vendorId,
      linkId: link.id,
      recallStatus: link.recallStatus ?? null,
    }));
}
