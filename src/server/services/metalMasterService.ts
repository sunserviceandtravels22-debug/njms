import { db } from '@/server/db';
import { Metal } from '@prisma/client';
import { PostingRules } from '@/server/services/postingRules';
import { writeLog } from '@/server/services/activityLog';

export interface DepositMetalInput {
  customerId: string;
  metal: Metal;
  grossWeightMg: number;
  purityPpt: number;
  byUserId: string;
  notes?: string;
}

export interface RedeemMetalInput {
  accountNo: string;
  fineWeightMg: number;
  saleId: string;
  byUserId: string;
}

export interface CashOutMetalInput {
  accountNo: string;
  fineWeightMg: number;
  spotRatePaisePerGram: bigint;
  byUserId: string;
}

export const MetalMasterService = {
  /**
   * Seed standard Sarafa Gold & Silver purity master tiers (Blueprint §4A.1)
   */
  async ensureMetalMaster() {
    const count = await db.metalMaster.count();
    if (count > 0) return;

    const standards = [
      {
        metal: Metal.GOLD,
        purityGrade: '24K Fine Gold (999)',
        purityPpt: 999,
        rateQuotedBasis: 'PER_10G',
        hsnCode: '7113',
        meltLossBp: 100,
        hallmarkRequired: true,
      },
      {
        metal: Metal.GOLD,
        purityGrade: '22K Standard Gold (916)',
        purityPpt: 916,
        rateQuotedBasis: 'PER_10G',
        hsnCode: '7113',
        meltLossBp: 150,
        hallmarkRequired: true,
      },
      {
        metal: Metal.GOLD,
        purityGrade: '18K Gold (750)',
        purityPpt: 750,
        rateQuotedBasis: 'PER_10G',
        hsnCode: '7113',
        meltLossBp: 200,
        hallmarkRequired: true,
      },
      {
        metal: Metal.GOLD,
        purityGrade: '14K Gold (585)',
        purityPpt: 585,
        rateQuotedBasis: 'PER_10G',
        hsnCode: '7113',
        meltLossBp: 250,
        hallmarkRequired: true,
      },
      {
        metal: Metal.SILVER,
        purityGrade: 'Fine Silver Bullion (999)',
        purityPpt: 999,
        rateQuotedBasis: 'PER_KG',
        hsnCode: '7114',
        meltLossBp: 200,
        hallmarkRequired: false,
      },
      {
        metal: Metal.SILVER,
        purityGrade: 'Sterling Silver (925)',
        purityPpt: 925,
        rateQuotedBasis: 'PER_KG',
        hsnCode: '7114',
        meltLossBp: 250,
        hallmarkRequired: false,
      },
      {
        metal: Metal.SILVER,
        purityGrade: 'Traditional Payal Silver (835)',
        purityPpt: 835,
        rateQuotedBasis: 'PER_KG',
        hsnCode: '7114',
        meltLossBp: 350,
        hallmarkRequired: false,
      },
      {
        metal: Metal.SILVER,
        purityGrade: 'Puja Utensil Silver (800)',
        purityPpt: 800,
        rateQuotedBasis: 'PER_KG',
        hsnCode: '7114',
        meltLossBp: 400,
        hallmarkRequired: false,
      },
    ];

    for (const item of standards) {
      await db.metalMaster.upsert({
        where: {
          metal_purityPpt: {
            metal: item.metal,
            purityPpt: item.purityPpt,
          },
        },
        update: {},
        create: item,
      });
    }
  },

  /**
   * Deposit pure silver/gold into Customer Metal Credit account (Blueprint §4A.2 Mode 5)
   */
  async depositMetal(input: DepositMetalInput) {
    const fineWeightMg = Math.round((input.grossWeightMg * input.purityPpt) / 1000);
    const year = new Date().getFullYear();

    return await db.$transaction(async (tx) => {
      // Find or create active account
      let account = await tx.customerMetalCredit.findFirst({
        where: {
          customerId: input.customerId,
          metal: input.metal,
          status: 'ACTIVE',
        },
      });

      if (!account) {
        const count = await tx.customerMetalCredit.count();
        const accountNo = `CMC-${input.metal.slice(0, 1)}-${year}-${String(count + 1).padStart(4, '0')}`;

        account = await tx.customerMetalCredit.create({
          data: {
            accountNo,
            customerId: input.customerId,
            metal: input.metal,
            balanceFineMg: BigInt(fineWeightMg),
            totalDepositedMg: BigInt(fineWeightMg),
            status: 'ACTIVE',
            validTill: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000), // 1-year validity
            notes: input.notes,
            createdById: input.byUserId,
          },
        });
      } else {
        account = await tx.customerMetalCredit.update({
          where: { id: account.id },
          data: {
            balanceFineMg: account.balanceFineMg + BigInt(fineWeightMg),
            totalDepositedMg: account.totalDepositedMg + BigInt(fineWeightMg),
          },
        });
      }

      // Record in Activity Log
      await writeLog({
        module: 'METAL_MASTER',
        entityType: 'CUSTOMER_METAL_CREDIT',
        entityId: account.id,
        action: 'METAL_DEPOSITED',
        after: {
          accountNo: account.accountNo,
          metal: input.metal,
          grossWeightMg: input.grossWeightMg,
          purityPpt: input.purityPpt,
          fineWeightMg,
          newBalanceFineMg: account.balanceFineMg.toString(),
        },
        userId: input.byUserId,
        tx,
      });

      return account;
    });
  },

  /**
   * Redeem customer metal credit balance against a retail sale
   */
  async redeemMetal(input: RedeemMetalInput) {
    return await db.$transaction(async (tx) => {
      const account = await tx.customerMetalCredit.findUnique({
        where: { accountNo: input.accountNo },
      });

      if (!account) throw new Error('Customer metal credit account not found');
      if (account.status !== 'ACTIVE') throw new Error(`Account is not active: ${account.status}`);

      const redeemMg = BigInt(input.fineWeightMg);
      if (account.balanceFineMg < redeemMg) {
        throw new Error(
          `Insufficient metal balance: Available ${Number(account.balanceFineMg) / 1000}g, requested ${input.fineWeightMg / 1000}g`
        );
      }

      const newBalance = account.balanceFineMg - redeemMg;
      const newStatus = newBalance === 0n ? 'REDEEMED' : 'ACTIVE';

      const updated = await tx.customerMetalCredit.update({
        where: { id: account.id },
        data: {
          balanceFineMg: newBalance,
          totalRedeemedMg: account.totalRedeemedMg + redeemMg,
          status: newStatus,
        },
      });

      await writeLog({
        module: 'METAL_MASTER',
        entityType: 'CUSTOMER_METAL_CREDIT',
        entityId: account.id,
        action: 'METAL_REDEEMED_IN_SALE',
        after: {
          accountNo: account.accountNo,
          saleId: input.saleId,
          redeemedFineMg: input.fineWeightMg,
          newBalanceFineMg: newBalance.toString(),
          status: newStatus,
        },
        userId: input.byUserId,
        tx,
      });

      return updated;
    });
  },
};
