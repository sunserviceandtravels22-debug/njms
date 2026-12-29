// Implements: Doc 13 §54.4, §54.6 | Blueprint M15 & Gap 2: Settlement Queue Engine
// Handles floating-rate wholesaler and supplier purchases pending rate fixation.
// Supports partial tranche rate fixation, barter metal-to-metal settlement, and cash settlement.

import { todayInIndia } from '@/domain/dates';
import { db } from '@/server/db';
import { Prisma, Metal } from '@prisma/client';
import { writeLog, LogAction } from './activityLog';
import { computeRateVarianceBp } from '@/domain/touchCalc';
import { PostingRules } from './postingRules';

export type SettlementMode = 'CASH_BANK' | 'LAGDI_BARTER' | 'SCRAP_OFFSET';

export interface SettleQueueParams {
  lotIds: string[];
  settlementRatePaisePerGram: bigint;
  fineMgToFix?: number; // Partial tranche fixation (optional)
  settlementMode?: SettlementMode;
  reason?: string;
  overrideVarianceWarning?: boolean;
}

export async function listQueuedSettlements(filter?: {
  vendorId?: string;
}) {
  const where: Prisma.PurchaseLotWhereInput = {
    rateMode: 'QUEUED_FLOATING',
    status: { in: ['RATE_OPEN', 'PARTLY_FIXED'] as any },
  };

  if (filter?.vendorId) {
    where.vendorId = filter.vendorId;
  }

  return db.purchaseLot.findMany({
    where,
    orderBy: { createdAt: 'desc' },
  });
}

export async function bulkSettleQueue(
  params: SettleQueueParams,
  userId: string
) {
  return db.$transaction(async (tx) => {
    const lots = await tx.purchaseLot.findMany({
      where: { id: { in: params.lotIds } },
    });

    if (lots.length === 0) {
      throw new Error('No purchase lots found for settlement');
    }

    const settledResults = [];
    const mode = params.settlementMode || 'CASH_BANK';

    for (const lot of lots) {
      // 1. Check rate variance guard (3% = 300 bp default)
      if (lot.provisionalRatePaise > 0n) {
        const varianceBp = Math.abs(
          computeRateVarianceBp(lot.provisionalRatePaise, params.settlementRatePaisePerGram)
        );
        if (varianceBp > 300 && !params.overrideVarianceWarning) {
          throw new Error(
            `Rate variance is ${varianceBp} bp (> 3.0%). Requires confirmation / override.`
          );
        }
      }

      // 2. Determine fine weight to settle in this tranche
      const currentOpenFineMg = lot.openFineMg > 0 ? lot.openFineMg : lot.totalFineMg;
      const fineMgSettling =
        params.fineMgToFix && params.fineMgToFix > 0 && params.fineMgToFix < currentOpenFineMg
          ? params.fineMgToFix
          : currentOpenFineMg;

      const remainingOpenFineMg = currentOpenFineMg - fineMgSettling;
      const isFullySettled = remainingOpenFineMg === 0;

      // 3. Final payable for settled tranche = fineMg * ratePaise / 1000
      const tranchePayablePaise =
        (BigInt(fineMgSettling) * params.settlementRatePaisePerGram) / 1000n;

      // 4. Update PurchaseLot
      const updatedLot = await tx.purchaseLot.update({
        where: { id: lot.id },
        data: {
          status: isFullySettled ? 'FIXED' : 'PARTLY_FIXED',
          settledAt: new Date(),
          settledRatePaisePerGram: params.settlementRatePaisePerGram,
          settledById: userId,
          provisionalValuePaise: tranchePayablePaise,
          openFineMg: remainingOpenFineMg,
        },
      });

      // 5. Record RateFixEvent
      await tx.rateFixEvent.create({
        data: {
          purchaseLotId: lot.id,
          fineMgFixed: fineMgSettling,
          fixedRatePaise: params.settlementRatePaisePerGram,
          metalValuePaise: tranchePayablePaise,
          note: params.reason ?? `Settled via queue (${mode}, tranche: ${(fineMgSettling / 1000).toFixed(3)}g)`,
          byUserId: userId,
        },
      });

      // 6. Handle Barter or Scrap Outflow if applicable
      if (mode === 'LAGDI_BARTER') {
        await PostingRules.postMetalMove(tx, {
          businessDate: new Date(todayInIndia()),
          fromLocationId: 'VAULT_BULLION',
          toLocationId: `VENDOR_${lot.vendorId}`,
          metal: 'GOLD',
          purityPpt: 999,
          grossWeightMg: fineMgSettling,
          fineWeightMg: Math.round((fineMgSettling * 999) / 1000),
          ownershipClass: 'OWNED',
          reason: `Lagdi Barter settlement for lot ${lot.id}`,
          refId: lot.id,
          byUserId: userId,
        });
      } else if (mode === 'SCRAP_OFFSET') {
        await PostingRules.postMetalMove(tx, {
          businessDate: new Date(todayInIndia()),
          fromLocationId: 'SCRAP_LOCKER',
          toLocationId: `VENDOR_${lot.vendorId}`,
          metal: 'GOLD',
          purityPpt: 916,
          grossWeightMg: Math.round((fineMgSettling * 1000) / 916),
          fineWeightMg: fineMgSettling,
          ownershipClass: 'OWNED',
          reason: `Old gold scrap offset settlement for lot ${lot.id}`,
          refId: lot.id,
          byUserId: userId,
        });
      }

      // 7. ActivityLog
      await writeLog({
        tx,
        userId,
        module: 'PURCHASE',
        action: LogAction.RATE_CHANGE,
        entityType: 'PurchaseLot',
        entityId: lot.id,
        before: { status: lot.status, ratePaise: lot.provisionalRatePaise.toString() },
        after: {
          status: isFullySettled ? 'FIXED' : 'PARTLY_FIXED',
          settledRatePaise: params.settlementRatePaisePerGram.toString(),
          settledFineMg: fineMgSettling,
          remainingOpenFineMg,
          tranchePayablePaise: tranchePayablePaise.toString(),
          settlementMode: mode,
        },
        reasonText: params.reason,
      });

      settledResults.push(updatedLot);
    }

    return settledResults;
  });
}
