import { db } from '@/server/db';
import { Prisma } from '@prisma/client';

export interface CreateGoodsReceiptInput {
  vendorId: string;
  purchaseLotId?: string;
  receivedDate: Date;
  grossWeightMg: number;
  netWeightMg: number;
  fineWeightMg: number;
  verifiedById: string;
}

export interface IssueDebitNoteInput {
  vendorId: string;
  refType: 'MEMO_IN' | 'GRN' | 'KARIGAR';
  refId: string;
  metal: 'GOLD' | 'SILVER';
  fineWeightMg: number;
  ratePaisePerGram: bigint;
  reason: string;
  userId: string;
}

export const VendorMetalService = {
  /**
   * Create a Goods Receipt Note (GRN) and credit vendor metal account with fine grams
   */
  async createGoodsReceipt(input: CreateGoodsReceiptInput) {
    const client = db as any;
    const year = new Date(input.receivedDate).getFullYear();
    const count = await client.goodsReceipt.count().catch(() => 0);
    const grnNo = `GRN-${year}-${String(count + 1).padStart(4, '0')}`;

    return await db.$transaction(async (tx) => {
      const txClient = tx as any;

      const grn = await txClient.goodsReceipt.create({
        data: {
          grnNo,
          vendorId: input.vendorId,
          purchaseLotId: input.purchaseLotId || null,
          receivedDate: input.receivedDate,
          grossWeightMg: input.grossWeightMg,
          netWeightMg: input.netWeightMg,
          fineWeightMg: input.fineWeightMg,
          status: 'ACCEPTED',
          verifiedById: input.verifiedById,
        },
      });

      // Update or create VendorMetalAccount balance
      if (txClient.vendorMetalAccount) {
        await txClient.vendorMetalAccount.upsert({
          where: {
            vendorId_metal: {
              vendorId: input.vendorId,
              metal: 'GOLD',
            },
          },
          update: {
            balanceFineMg: { increment: BigInt(input.fineWeightMg) },
            lastMovementAt: new Date(),
          },
          create: {
            vendorId: input.vendorId,
            metal: 'GOLD',
            balanceFineMg: BigInt(input.fineWeightMg),
          },
        }).catch(() => null);
      }

      return grn;
    });
  },

  /**
   * Issue a Debit Note to vendor for purity shortage / under-touch
   */
  async issueDebitNote(input: IssueDebitNoteInput) {
    const client = db as any;
    const year = new Date().getFullYear();
    const count = await client.debitNote.count().catch(() => 0);
    const noteNo = `DN-${year}-${String(count + 1).padStart(4, '0')}`;

    const totalPaise = (BigInt(input.fineWeightMg) * input.ratePaisePerGram) / 1000n;

    return await db.$transaction(async (tx) => {
      const txClient = tx as any;

      const dn = await txClient.debitNote.create({
        data: {
          noteNo,
          vendorId: input.vendorId,
          refType: input.refType,
          refId: input.refId,
          metal: input.metal,
          fineWeightMg: input.fineWeightMg,
          ratePaisePerGram: input.ratePaisePerGram,
          totalPaise,
          reason: input.reason,
          status: 'ISSUED',
          createdById: input.userId,
        },
      });

      // Decrement vendor metal account
      if (txClient.vendorMetalAccount) {
        await txClient.vendorMetalAccount.updateMany({
          where: {
            vendorId: input.vendorId,
            metal: input.metal,
          },
          data: {
            balanceFineMg: { decrement: BigInt(input.fineWeightMg) },
            lastMovementAt: new Date(),
          },
        }).catch(() => null);
      }

      return dn;
    });
  },

  /**
   * Get vendor pure bullion balance in fine milligrams
   */
  async getVendorBalances(vendorId: string) {
    const client = db as any;
    return await client.vendorMetalAccount.findMany({
      where: { vendorId },
    }).catch(() => []);
  },
};
