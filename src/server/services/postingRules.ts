/**
 * PostingRules — the central ledger hub for NJMS.
 *
 * Blueprint §4.1: "Five Ledgers" rule — every business event posts to:
 *   1. Payment / CashTxn  (cash flow)
 *   2. MetalLedgerEntry   (fine-metal double-entry)
 *   3. InventoryItem      (stock ownership)
 *   4. CustodyMovement    (physical location)
 *   5. OutboxEvent        (reliable downstream fan-out)
 *
 * RULE: No module may write directly to MetalLedgerEntry, Payment, or
 * CashTxn. All writes must pass through this service.
 */

import { PrismaClient } from '@prisma/client';

// ─── Types ────────────────────────────────────────────────────────────────────

export type TxClient = Omit<
  PrismaClient,
  '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'
>;

export type MetalKind = 'GOLD' | 'SILVER';
export type OwnershipClass = 'OWNED' | 'HELD_FOR_OTHERS' | 'BORROWED';
export type Direction = 'IN' | 'OUT';

export interface MetalLedgerParams {
  shopId?: string;
  businessDate: Date;
  metal: MetalKind;
  purityPpt: number;
  ownershipClass: OwnershipClass;
  locationId?: string;
  direction: Direction;
  fineWeightMg: number;
  grossWeightMg: number;
  refType: string;
  refId: string;
  rateSnapshotId?: string;
  byUserId: string;
  reversedOfId?: string;
}

export interface SalePostingParams {
  saleId: string;
  shopId?: string;
  businessDate: Date;
  items: Array<{
    inventoryItemId: string;
    metal: MetalKind;
    purityPpt: number;
    grossWeightMg: number;
    fineWeightMg: number;
  }>;
  byUserId: string;
  rateSnapshotId?: string;
}

export interface GirviOpenPostingParams {
  loanId: string;
  shopId?: string;
  businessDate: Date;
  items: Array<{
    metal: MetalKind;
    purityPpt: number;
    grossWeightMg: number;
    fineWeightMg: number;
  }>;
  disbursedPaise: bigint;
  byUserId: string;
  rateSnapshotId?: string;
}

export interface GirviRedeemPostingParams {
  loanId: string;
  shopId?: string;
  businessDate: Date;
  items: Array<{
    metal: MetalKind;
    purityPpt: number;
    grossWeightMg: number;
    fineWeightMg: number;
  }>;
  receivedPaise: bigint;
  byUserId: string;
}

export interface OldGoldPostingParams {
  voucherId: string;
  shopId?: string;
  businessDate: Date;
  metal: MetalKind;
  purityPpt: number;
  grossWeightMg: number;
  fineWeightMg: number;
  paidPaise: bigint;
  byUserId: string;
  rateSnapshotId?: string;
}

export interface MemoInPostingParams {
  memoInId: string;
  shopId?: string;
  businessDate: Date;
  lines: Array<{
    metal: MetalKind;
    purityPpt: number;
    grossWeightMg: number;
    fineWeightMg: number;
  }>;
  byUserId: string;
}

export interface MemoInReturnPostingParams {
  memoId: string;
  lineId: string;
  shopId?: string;
  gatePassNo: string;
  metal: MetalKind;
  purityPpt: number;
  grossWeightMg: number;
  netWeightMg: number;
  fineWeightMg?: number;
  businessDate: Date;
  userId: string;
}

export interface MemoInConvertPostingParams {
  memoId: string;
  lineId: string;
  purchaseLotId: string;
  shopId?: string;
  metal: MetalKind;
  purityPpt: number;
  grossWeightMg: number;
  netWeightMg: number;
  fineWeightMg?: number;
  businessDate: Date;
  userId: string;
}

export interface MetalMovePostingParams {
  shopId?: string;
  businessDate: Date;
  fromLocationId: string;
  toLocationId: string;
  metal: MetalKind;
  purityPpt: number;
  grossWeightMg: number;
  fineWeightMg: number;
  ownershipClass: OwnershipClass;
  reason: string;
  refId: string;
  byUserId: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function today(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

async function writeMetal(
  tx: TxClient,
  params: MetalLedgerParams,
): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (tx as any).metalLedgerEntry.create({
    data: {
      shopId: params.shopId ?? 'main',
      businessDate: params.businessDate,
      metal: params.metal,
      purityPpt: params.purityPpt,
      ownershipClass: params.ownershipClass,
      locationId: params.locationId,
      direction: params.direction,
      fineWeightMg: params.fineWeightMg,
      grossWeightMg: params.grossWeightMg,
      refType: params.refType,
      refId: params.refId,
      rateSnapshotId: params.rateSnapshotId,
      byUserId: params.byUserId,
      reversedOfId: params.reversedOfId,
    },
  });
}

async function writeOutbox(
  tx: TxClient,
  eventType: string,
  entityType: string,
  entityId: string,
  payload: Record<string, unknown>,
): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (tx as any).outboxEvent.create({
    data: { eventType, entityType, entityId, payload, status: 'PENDING' },
  });
}

// ─── Public API ───────────────────────────────────────────────────────────────

export const PostingRules = {
  /**
   * Post a completed sale.
   *
   * Writes:
   * - MetalLedgerEntry OUT (OWNED) per item
   * - InventoryItem.status = SOLD per item
   * - OutboxEvent SALE_COMPLETED
   *
   * NOTE: Payment/CashTxn rows must be created by the calling service
   * before invoking this method (they are coupled to the sale row id).
   */
  async postSaleEvent(tx: TxClient, params: SalePostingParams): Promise<void> {
    const businessDate = params.businessDate ?? today();

    for (const item of params.items) {
      await writeMetal(tx, {
        shopId: params.shopId,
        businessDate,
        metal: item.metal,
        purityPpt: item.purityPpt,
        ownershipClass: 'OWNED',
        direction: 'OUT',
        fineWeightMg: item.fineWeightMg,
        grossWeightMg: item.grossWeightMg,
        refType: 'SALE',
        refId: params.saleId,
        rateSnapshotId: params.rateSnapshotId,
        byUserId: params.byUserId,
      });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (tx as any).inventoryItem.update({
        where: { id: item.inventoryItemId },
        data: { status: 'SOLD' },
      });
    }

    await writeOutbox(tx, 'SALE_COMPLETED', 'Sale', params.saleId, {
      saleId: params.saleId,
      itemCount: params.items.length,
    });
  },

  /**
   * Post a Girvi (pledge) loan opening.
   *
   * Writes:
   * - MetalLedgerEntry IN (HELD_FOR_OTHERS) per pledged item
   * - OutboxEvent GIRVI_OPENED
   */
  async postGirviOpen(
    tx: TxClient,
    params: GirviOpenPostingParams,
  ): Promise<void> {
    const businessDate = params.businessDate ?? today();

    for (const item of params.items) {
      await writeMetal(tx, {
        shopId: params.shopId,
        businessDate,
        metal: item.metal,
        purityPpt: item.purityPpt,
        ownershipClass: 'HELD_FOR_OTHERS',
        direction: 'IN',
        fineWeightMg: item.fineWeightMg,
        grossWeightMg: item.grossWeightMg,
        refType: 'GIRVI',
        refId: params.loanId,
        rateSnapshotId: params.rateSnapshotId,
        byUserId: params.byUserId,
      });
    }

    await writeOutbox(tx, 'GIRVI_OPENED', 'GirviLoan', params.loanId, {
      loanId: params.loanId,
      disbursedPaise: params.disbursedPaise.toString(),
    });
  },

  /**
   * Post a Girvi redemption.
   *
   * Writes:
   * - MetalLedgerEntry OUT (HELD_FOR_OTHERS) per returned item
   * - OutboxEvent GIRVI_REDEEMED
   */
  async postGirviRedeem(
    tx: TxClient,
    params: GirviRedeemPostingParams,
  ): Promise<void> {
    const businessDate = params.businessDate ?? today();

    for (const item of params.items) {
      await writeMetal(tx, {
        shopId: params.shopId,
        businessDate,
        metal: item.metal,
        purityPpt: item.purityPpt,
        ownershipClass: 'HELD_FOR_OTHERS',
        direction: 'OUT',
        fineWeightMg: item.fineWeightMg,
        grossWeightMg: item.grossWeightMg,
        refType: 'GIRVI',
        refId: params.loanId,
        byUserId: params.byUserId,
      });
    }

    await writeOutbox(tx, 'GIRVI_REDEEMED', 'GirviLoan', params.loanId, {
      loanId: params.loanId,
      receivedPaise: params.receivedPaise.toString(),
    });
  },

  /**
   * Post an old-gold / scrap purchase.
   *
   * Writes:
   * - MetalLedgerEntry IN (OWNED) for purchased scrap
   * - OutboxEvent OLD_GOLD_PURCHASED
   */
  async postOldGoldPurchase(
    tx: TxClient,
    params: OldGoldPostingParams,
  ): Promise<void> {
    const businessDate = params.businessDate ?? today();

    await writeMetal(tx, {
      shopId: params.shopId,
      businessDate,
      metal: params.metal,
      purityPpt: params.purityPpt,
      ownershipClass: 'OWNED',
      direction: 'IN',
      fineWeightMg: params.fineWeightMg,
      grossWeightMg: params.grossWeightMg,
      refType: 'OLD_GOLD',
      refId: params.voucherId,
      rateSnapshotId: params.rateSnapshotId,
      byUserId: params.byUserId,
    });

    await writeOutbox(
      tx,
      'OLD_GOLD_PURCHASED',
      'OldGoldVoucher',
      params.voucherId,
      {
        voucherId: params.voucherId,
        fineWeightMg: params.fineWeightMg,
        paidPaise: params.paidPaise.toString(),
      },
    );
  },

  /**
   * Post a Memo-In consignment receipt (wholesaler goods held for approval).
   *
   * Writes:
   * - MetalLedgerEntry IN (HELD_FOR_OTHERS) per consignment line
   * - OutboxEvent MEMO_IN_RECEIVED
   */
  async postMemoInReceipt(
    tx: TxClient,
    params: MemoInPostingParams,
  ): Promise<void> {
    const businessDate = params.businessDate ?? today();

    for (const line of params.lines) {
      await writeMetal(tx, {
        shopId: params.shopId,
        businessDate,
        metal: line.metal,
        purityPpt: line.purityPpt,
        ownershipClass: 'HELD_FOR_OTHERS',
        direction: 'IN',
        fineWeightMg: line.fineWeightMg,
        grossWeightMg: line.grossWeightMg,
        refType: 'MEMO_IN',
        refId: params.memoInId,
        byUserId: params.byUserId,
      });
    }

    await writeOutbox(tx, 'MEMO_IN_RECEIVED', 'MemoIn', params.memoInId, {
      memoInId: params.memoInId,
      lineCount: params.lines.length,
    });
  },

  /**
   * Post a Memo-In consignment return to wholesaler.
   *
   * Writes:
   * - MetalLedgerEntry OUT (HELD_FOR_OTHERS) releasing held consignment metal
   * - OutboxEvent MEMO_IN_RETURNED
   */
  async postMemoInReturn(
    tx: TxClient,
    params: MemoInReturnPostingParams,
  ): Promise<void> {
    const businessDate = params.businessDate ?? today();
    const fineWeightMg =
      params.fineWeightMg ??
      Math.round((params.netWeightMg * params.purityPpt) / 1000);

    await writeMetal(tx, {
      shopId: params.shopId,
      businessDate,
      metal: params.metal,
      purityPpt: params.purityPpt,
      ownershipClass: 'HELD_FOR_OTHERS',
      direction: 'OUT',
      fineWeightMg,
      grossWeightMg: params.grossWeightMg,
      refType: 'MEMO_IN',
      refId: params.lineId,
      byUserId: params.userId,
    });

    await writeOutbox(tx, 'MEMO_IN_RETURNED', 'MemoInLine', params.lineId, {
      memoInId: params.memoId,
      lineId: params.lineId,
      gatePassNo: params.gatePassNo,
      metal: params.metal,
      fineWeightMg,
    });
  },

  /**
   * Post a Memo-In conversion to shop ownership & purchase lot.
   *
   * Writes atomically:
   * - MetalLedgerEntry OUT (HELD_FOR_OTHERS) exiting consignment custody
   * - MetalLedgerEntry IN (OWNED) booking converted purchase ownership
   * - OutboxEvent MEMO_IN_CONVERTED
   */
  async postMemoInConvert(
    tx: TxClient,
    params: MemoInConvertPostingParams,
  ): Promise<void> {
    const businessDate = params.businessDate ?? today();
    const fineWeightMg =
      params.fineWeightMg ??
      Math.round((params.netWeightMg * params.purityPpt) / 1000);

    await writeMetal(tx, {
      shopId: params.shopId,
      businessDate,
      metal: params.metal,
      purityPpt: params.purityPpt,
      ownershipClass: 'HELD_FOR_OTHERS',
      direction: 'OUT',
      fineWeightMg,
      grossWeightMg: params.grossWeightMg,
      refType: 'MEMO_IN',
      refId: params.lineId,
      byUserId: params.userId,
    });

    await writeMetal(tx, {
      shopId: params.shopId,
      businessDate,
      metal: params.metal,
      purityPpt: params.purityPpt,
      ownershipClass: 'OWNED',
      direction: 'IN',
      fineWeightMg,
      grossWeightMg: params.grossWeightMg,
      refType: 'PURCHASE',
      refId: params.purchaseLotId,
      byUserId: params.userId,
    });

    await writeOutbox(tx, 'MEMO_IN_CONVERTED', 'MemoInLine', params.lineId, {
      memoInId: params.memoId,
      lineId: params.lineId,
      purchaseLotId: params.purchaseLotId,
      metal: params.metal,
      fineWeightMg,
    });
  },

  /**
   * Post a physical metal transfer between two locations within the shop.
   *
   * Writes:
   * - MetalLedgerEntry OUT (from) + MetalLedgerEntry IN (to)
   * - OutboxEvent METAL_MOVED
   */
  async postMetalMove(
    tx: TxClient,
    params: MetalMovePostingParams,
  ): Promise<void> {
    const businessDate = params.businessDate ?? today();

    await writeMetal(tx, {
      shopId: params.shopId,
      businessDate,
      metal: params.metal,
      purityPpt: params.purityPpt,
      ownershipClass: params.ownershipClass,
      locationId: params.fromLocationId,
      direction: 'OUT',
      fineWeightMg: params.fineWeightMg,
      grossWeightMg: params.grossWeightMg,
      refType: 'ADJUSTMENT',
      refId: params.refId,
      byUserId: params.byUserId,
    });

    await writeMetal(tx, {
      shopId: params.shopId,
      businessDate,
      metal: params.metal,
      purityPpt: params.purityPpt,
      ownershipClass: params.ownershipClass,
      locationId: params.toLocationId,
      direction: 'IN',
      fineWeightMg: params.fineWeightMg,
      grossWeightMg: params.grossWeightMg,
      refType: 'ADJUSTMENT',
      refId: params.refId,
      byUserId: params.byUserId,
    });

    await writeOutbox(tx, 'METAL_MOVED', 'MetalLedgerEntry', params.refId, {
      from: params.fromLocationId,
      to: params.toLocationId,
      metal: params.metal,
      fineWeightMg: params.fineWeightMg,
      reason: params.reason,
    });
  },

  /**
   * Reverse an existing MetalLedgerEntry.
   * Creates a mirror entry with opposite direction and reversedOfId set.
   * Dual control / Owner PIN must be enforced at the API route layer.
   */
  async reverseMetalEntry(
    tx: TxClient,
    originalEntryId: string,
    byUserId: string,
    businessDate?: Date,
  ): Promise<void> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const original = await (tx as any).metalLedgerEntry.findUniqueOrThrow({
      where: { id: originalEntryId },
    });

    await writeMetal(tx, {
      shopId: original.shopId,
      businessDate: businessDate ?? today(),
      metal: original.metal,
      purityPpt: original.purityPpt,
      ownershipClass: original.ownershipClass,
      locationId: original.locationId,
      direction: original.direction === 'IN' ? 'OUT' : 'IN',
      fineWeightMg: original.fineWeightMg,
      grossWeightMg: original.grossWeightMg,
      refType: original.refType,
      refId: original.refId,
      byUserId,
      reversedOfId: originalEntryId,
    });
  },
} as const;
