import { db } from '@/server/db';
import { ItemStatus, Metal } from '@prisma/client';

export interface NetPositionReport {
  metal: 'GOLD' | 'SILVER';
  physicalStockGrams: number;
  unfixedMemoInGrams: number;
  unfixedCustomerAdvanceGrams: number;
  netOpenPositionGrams: number;
  spotRateRupeesPerGram: number;
  positionValueRupees: number;
  asOf: Date;
}

export const HedgeDesk = {
  /**
   * Computes showroom's Net Open Position (NOP) for Gold or Silver.
   * Real-time calculation across Physical Stock, Memo-In, and Custom Orders.
   */
  async computeNetPosition(metalKind: 'GOLD' | 'SILVER' = 'GOLD'): Promise<NetPositionReport> {
    const prismaMetal = metalKind === 'SILVER' ? Metal.SILVER : Metal.GOLD;

    // 1. Owned physical stock fine weight
    const stockItems = await db.inventoryItem.findMany({
      where: {
        metal: prismaMetal,
        status: ItemStatus.IN_STOCK,
        ownership: 'OWNED',
      },
      select: {
        netWeightMg: true,
        purityPpt: true,
      },
    });

    let totalPhysicalFineMg = 0n;
    for (const item of stockItems) {
      const fine = (BigInt(item.netWeightMg) * BigInt(item.purityPpt)) / 1000n;
      totalPhysicalFineMg += fine;
    }

    // 2. Unfixed Memo-In items
    const memoLines = await db.memoInLine.findMany({
      where: {
        metal: metalKind,
        status: 'RECEIVED',
      },
      select: {
        netMg: true,
        testedPurityPpt: true,
        statedPurityPpt: true,
      },
    }).catch(() => []);

    let totalMemoInFineMg = 0n;
    for (const line of memoLines) {
      const purity = line.testedPurityPpt ?? line.statedPurityPpt ?? 916;
      const fine = (BigInt(line.netMg) * BigInt(purity)) / 1000n;
      totalMemoInFineMg += fine;
    }

    // 3. Customer orders with rate risk
    const pendingOrders = await db.customOrder.findMany({
      where: {
        metal: prismaMetal,
        status: { in: ['BOOKED', 'METAL_ISSUED', 'IN_PRODUCTION', 'HALLMARKING', 'READY_IN_SHOP'] },
      },
      select: {
        targetGrossWeightMg: true,
        targetPurityPpt: true,
      },
    }).catch(() => []);

    let totalCustomerAdvanceFineMg = 0n;
    for (const order of pendingOrders) {
      totalCustomerAdvanceFineMg +=
        (BigInt(order.targetGrossWeightMg) * BigInt(order.targetPurityPpt)) / 1000n;
    }

    // Net Open Position (Fine Milligrams)
    const netOpenFineMg = totalPhysicalFineMg - totalCustomerAdvanceFineMg;

    // Latest spot rate
    const latestRate = await db.rateSnapshot.findFirst({
      orderBy: { effectiveAt: 'desc' },
      select: { gold24Paise: true, silver999Paise: true },
    });
    const spotRatePaise =
      metalKind === 'SILVER'
        ? (latestRate?.silver999Paise ?? 9000n) // fallback ₹90/g
        : (latestRate?.gold24Paise ?? 750000n); // fallback ₹7,500/g

    const positionValuePaise = (netOpenFineMg * spotRatePaise) / 1000n;

    // Persist snapshot
    if ((db as any).positionSnapshot) {
      await (db as any).positionSnapshot.create({
        data: {
          metal: metalKind,
          physicalStockFineMg: totalPhysicalFineMg,
          unfixedMemoInFineMg: totalMemoInFineMg,
          unfixedCustomerAdvanceFineMg: totalCustomerAdvanceFineMg,
          netOpenPositionFineMg: netOpenFineMg,
          spotRatePaisePerGram: spotRatePaise,
          unrealizedGainLossPaise: 0n,
          snapshotAt: new Date(),
        },
      }).catch(() => null);
    }

    return {
      metal: metalKind,
      physicalStockGrams: Number(totalPhysicalFineMg) / 1000,
      unfixedMemoInGrams: Number(totalMemoInFineMg) / 1000,
      unfixedCustomerAdvanceGrams: Number(totalCustomerAdvanceFineMg) / 1000,
      netOpenPositionGrams: Number(netOpenFineMg) / 1000,
      spotRateRupeesPerGram: Number(spotRatePaise) / 100,
      positionValueRupees: Number(positionValuePaise) / 100,
      asOf: new Date(),
    };
  },

  /**
   * Record a rate-fixing lock event (Bhao-Katna)
   */
  async lockRate(params: {
    metal: 'GOLD' | 'SILVER';
    source: 'MEMO_IN' | 'ADVANCE_ORDER' | 'BULLION_PURCHASE';
    refId: string;
    fineWeightMg: number;
    ratePaisePerGram: bigint;
    userId: string;
  }) {
    if ((db as any).rateFixEvent) {
      return await (db as any).rateFixEvent.create({
        data: {
          metal: params.metal,
          source: params.source,
          refId: params.refId,
          fineWeightMg: params.fineWeightMg,
          ratePaisePerGram: params.ratePaisePerGram,
          fixedAt: new Date(),
          fixedByUserId: params.userId,
        },
      });
    }
  },
};
