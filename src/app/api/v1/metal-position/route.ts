import { NextResponse } from 'next/server';
import { db } from '@/server/db';
import { getSessionUser } from '@/server/auth';
import { ItemStatus, Metal, GirviStatus } from '@prisma/client';
import { parsePurityToPctAndPpt } from '@/domain/girvi/girviValuation';

export const dynamic = 'force-dynamic';

interface MetalPositionNode {
  location: string;
  label: string;
  ownershipClass: string;
  fineWeightMg: number;
  rateSnapshotPaisePerGram?: number;
}

interface PositionSummary {
  metal: 'GOLD' | 'SILVER';
  ownedFineMg: number;
  heldForOthersMg: number;
  karigarMg: number;
  scrapMg: number;
  totalPhysicalMg: number;
  openLiabilityMg: number;
  netOpenPositionMg: number;
  spotPaisePerGram: number;
  markToMarketPaise: string; // bigint serialized as string or number in JSON
  isLong: boolean;
  positionBreach: boolean;
  nodes: MetalPositionNode[];
}

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    // 1. Latest spot rates
    const latestSnapshot = await db.rateSnapshot.findFirst({
      orderBy: { effectiveAt: 'desc' },
    });
    const spotGoldPaise = latestSnapshot?.gold24Paise ? Number(latestSnapshot.gold24Paise) : 750000;
    const spotSilverPaise = latestSnapshot?.silver999Paise ? Number(latestSnapshot.silver999Paise) : 9000;

    // Helper to compute summary for one metal
    async function computeSummary(metalKind: 'GOLD' | 'SILVER'): Promise<PositionSummary> {
      const prismaMetal = metalKind === 'SILVER' ? Metal.SILVER : Metal.GOLD;
      const spotRate = metalKind === 'GOLD' ? spotGoldPaise : spotSilverPaise;

      // 1. Vault owned items
      const vaultItems = await db.inventoryItem.findMany({
        where: {
          metal: prismaMetal,
          status: ItemStatus.IN_STOCK,
        },
        select: {
          netWeightMg: true,
          purityPpt: true,
        },
      });

      let ownedFineMg = 0;
      for (const it of vaultItems) {
        ownedFineMg += Math.round(((it.netWeightMg || 0) * (it.purityPpt || 916)) / 1000);
      }

      // 2. Scrap / Refinery Locker
      const scrapItems = await db.oldGoldItem.findMany({
        where: {
          metal: prismaMetal,
          status: { in: ['IN_SCRAP_LOCKER', 'SENT_TO_REFINERY'] },
        },
        select: {
          fineWeightMg: true,
          netWeightMg: true,
          testedPurityPpt: true,
        },
      });

      let scrapMg = 0;
      for (const si of scrapItems) {
        if (si.fineWeightMg) {
          scrapMg += si.fineWeightMg;
        } else {
          scrapMg += Math.round(((si.netWeightMg || 0) * (si.testedPurityPpt || 850)) / 1000);
        }
      }

      // 3. Karigars workshop
      let karigarMg = 0;
      if (metalKind === 'GOLD') {
        const karigarJobs = await db.karigarJobCard.findMany({
          where: {
            status: { in: ['ISSUED', 'IN_FABRICATION'] },
          },
          select: {
            metalIssuedFineMg: true,
            finishedNetMg: true,
            scrapReturnedMg: true,
          },
        });
        for (const kj of karigarJobs) {
          const issued = kj.metalIssuedFineMg || 0;
          const returned = Math.round(((kj.finishedNetMg || 0) + (kj.scrapReturnedMg || 0)) * 0.916);
          karigarMg += Math.max(0, issued - returned);
        }
      }

      // 4. Held for others: Girvi collateral & Memo-in wholesaler
      let heldForOthersMg = 0;
      const girviItems = await db.girviItem.findMany({
        where: {
          metal: prismaMetal,
          isReleased: false,
          girviLoan: {
            status: { in: [GirviStatus.ACTIVE, GirviStatus.PARTIAL, GirviStatus.OVERDUE] },
          },
        },
        select: {
          netWeightMg: true,
          purity: true,
        },
      });
      for (const gi of girviItems) {
        const { purityPpt } = parsePurityToPctAndPpt(gi.purity, metalKind);
        heldForOthersMg += Math.round(((gi.netWeightMg || 0) * purityPpt) / 1000);
      }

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
      });
      for (const ml of memoLines) {
        const purity = ml.testedPurityPpt || ml.statedPurityPpt || 916;
        heldForOthersMg += Math.round(((ml.netMg || 0) * purity) / 1000);
      }

      // 5. Open liability: Customer orders booked but undelivered
      const pendingOrders = await db.customOrder.findMany({
        where: {
          metal: prismaMetal,
          status: { in: ['BOOKED', 'METAL_ISSUED', 'IN_PRODUCTION', 'HALLMARKING', 'READY_IN_SHOP'] },
        },
        select: {
          targetGrossWeightMg: true,
          targetPurityPpt: true,
        },
      });

      let openLiabilityMg = 0;
      for (const po of pendingOrders) {
        openLiabilityMg += Math.round(((po.targetGrossWeightMg || 0) * (po.targetPurityPpt || 916)) / 1000);
      }

      const totalPhysicalMg = ownedFineMg + scrapMg + karigarMg;
      const netOpenPositionMg = totalPhysicalMg - openLiabilityMg;
      const markToMarketPaise = BigInt(Math.round((netOpenPositionMg * spotRate) / 1000));
      const isLong = netOpenPositionMg >= 0;
      // Breach threshold: 10kg gold (10,000,000 mg) or 100kg silver (100,000,000 mg)
      const breachThreshold = metalKind === 'GOLD' ? 10_000_000 : 100_000_000;
      const positionBreach = Math.abs(netOpenPositionMg) > breachThreshold;

      const nodes: MetalPositionNode[] = [
        {
          location: 'VAULT',
          label: 'Showroom Main Vault (Finished Stock)',
          ownershipClass: 'OWNED',
          fineWeightMg: ownedFineMg,
          rateSnapshotPaisePerGram: spotRate,
        },
        {
          location: 'SCRAP_LOCKER',
          label: 'Old Gold Scrap & Refinery Bar Locker',
          ownershipClass: 'OWNED',
          fineWeightMg: scrapMg,
          rateSnapshotPaisePerGram: spotRate,
        },
        {
          location: 'KARIGAR',
          label: 'Artisan Workshop (Active Hisab)',
          ownershipClass: 'OWNED',
          fineWeightMg: karigarMg,
          rateSnapshotPaisePerGram: spotRate,
        },
        {
          location: 'MEMO_IN',
          label: 'Wholesaler Approval Stock (Memo-In)',
          ownershipClass: 'HELD_FOR_OTHERS',
          fineWeightMg: heldForOthersMg,
          rateSnapshotPaisePerGram: spotRate,
        },
      ];

      return {
        metal: metalKind,
        ownedFineMg,
        heldForOthersMg,
        karigarMg,
        scrapMg,
        totalPhysicalMg,
        openLiabilityMg,
        netOpenPositionMg,
        spotPaisePerGram: spotRate,
        markToMarketPaise: markToMarketPaise.toString(),
        isLong,
        positionBreach,
        nodes,
      };
    }

    const [goldSummary, silverSummary] = await Promise.all([
      computeSummary('GOLD'),
      computeSummary('SILVER'),
    ]);

    return NextResponse.json({
      ok: true,
      data: {
        GOLD: goldSummary,
        SILVER: silverSummary,
      },
    });
  } catch (error: any) {
    console.error('Metal Position API Error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to compute metal position' },
      { status: 500 }
    );
  }
}
