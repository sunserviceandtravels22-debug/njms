import { db } from '@/server/db';
import { Prisma, ItemStatus } from '@prisma/client';
import { syncStock } from '@/server/services/stockLedger';

export interface CreateHallmarkBatchInput {
  dispatchDate: Date;
  centreId: string;
  itemIds: string[];
  userId: string;
}

export interface ReceiveHallmarkBatchItemInput {
  batchItemId: string;
  inventoryItemId: string;
  huid?: string;
  postHallmarkWeightMg?: number;
  status: 'HUID_MAPPED' | 'REJECTED_REMELTED' | 'REJECTED_DOWNGRADED';
  rejectReason?: string;
}

export interface ReceiveHallmarkBatchInput {
  batchId: string;
  receivedDate: Date;
  items: ReceiveHallmarkBatchItemInput[];
  userId: string;
}

export const HallmarkService = {
  /**
   * Create a new hallmarking dispatch batch and lock inventory items in transit
   */
  async createBatch(input: CreateHallmarkBatchInput) {
    const client = db as any;
    const year = new Date(input.dispatchDate).getFullYear();
    const count = await client.hallmarkBatch.count().catch(() => 0);
    const batchNo = `HMK-${year}-${String(count + 1).padStart(4, '0')}`;

    // Fetch items to snapshot weight and purity
    const invItems = await db.inventoryItem.findMany({
      where: { id: { in: input.itemIds } },
    });

    if (invItems.length === 0) {
      throw new Error('No valid inventory items selected for hallmarking batch');
    }

    return await db.$transaction(async (tx) => {
      const txClient = tx as any;

      const batch = await txClient.hallmarkBatch.create({
        data: {
          batchNo,
          dispatchDate: input.dispatchDate,
          centreId: input.centreId,
          status: 'DISPATCHED',
          createdById: input.userId,
          items: {
            create: invItems.map((it) => ({
              inventoryItemId: it.id,
              declaredPurityPpt: it.purityPpt,
              preHallmarkWeightMg: it.netWeightMg,
              status: 'SENT',
            })),
          },
        },
        include: {
          items: true,
        },
      });

      // Update inventory items to mark them out for hallmarking
      await tx.inventoryItem.updateMany({
        where: { id: { in: input.itemIds } },
        data: { status: ItemStatus.IN_STOCK },
      });

      return batch;
    });
  },

  /**
   * Receive hallmarked batch from BIS Assay Center and map 6-digit HUIDs to inventory
   */
  async receiveBatch(input: ReceiveHallmarkBatchInput) {
    return await db.$transaction(async (tx) => {
      const txClient = tx as any;

      const batch = await txClient.hallmarkBatch.findUnique({
        where: { id: input.batchId },
        include: { items: true },
      });

      if (!batch) {
        throw new Error('Hallmarking batch not found');
      }

      for (const updateItem of input.items) {
        const cleanHuid = updateItem.huid?.trim().toUpperCase() || null;
        const preWeight = batch.items.find((bi: any) => bi.id === updateItem.batchItemId)?.preHallmarkWeightMg || 0;
        const lossMg = updateItem.postHallmarkWeightMg ? preWeight - updateItem.postHallmarkWeightMg : 0;

        await txClient.hallmarkBatchItem.update({
          where: { id: updateItem.batchItemId },
          data: {
            huid: cleanHuid,
            postHallmarkWeightMg: updateItem.postHallmarkWeightMg || null,
            lossWeightMg: lossMg > 0 ? lossMg : 0,
            status: updateItem.status,
            rejectReason: updateItem.rejectReason || null,
          },
        });

        // If HUID successfully mapped, update inventory item
        if (cleanHuid && updateItem.status === 'HUID_MAPPED') {
          await tx.inventoryItem.update({
            where: { id: updateItem.inventoryItemId },
            data: {
              huid: cleanHuid,
              ...(updateItem.postHallmarkWeightMg ? { netWeightMg: updateItem.postHallmarkWeightMg } : {}),
            },
          });
        }
      }

      await syncStock(tx, batch.items.map((i: { inventoryItemId: string }) => i.inventoryItemId), { type: 'HALLMARK', userId: input.userId, refType: 'HALLMARK', refId: input.batchId });

      // Mark batch received / closed
      const updatedBatch = await txClient.hallmarkBatch.update({
        where: { id: input.batchId },
        data: {
          receivedDate: input.receivedDate,
          status: 'RECEIVED',
        },
        include: { items: true },
      });

      return updatedBatch;
    });
  },

  /**
   * List batches with status filter
   */
  async listBatches(status?: string) {
    const client = db as any;
    return await client.hallmarkBatch.findMany({
      where: status && status !== 'ALL' ? { status } : undefined,
      include: {
        items: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    }).catch(() => []);
  },
};
