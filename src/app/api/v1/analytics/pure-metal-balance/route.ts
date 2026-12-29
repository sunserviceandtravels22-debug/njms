import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/server/db';
import { getSessionUser } from '@/server/auth';
import { ItemStatus, Metal, GirviStatus } from '@prisma/client';
import { parsePurityToPctAndPpt } from '@/domain/girvi/girviValuation';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

interface MetalLocation {
  locationName: string;
  locationNameHi: string;
  goldGrossWeightGrams: number;
  goldNetWeightGrams: number;
  goldFineWeightGrams: number;
  silverGrossWeightGrams: number;
  silverNetWeightGrams: number;
  silverFineWeightGrams: number;
  itemCount: number;
}

async function handleGET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const paramGoldRate = searchParams.get('goldRate');
    const paramSilverRate = searchParams.get('silverRate');

    // 1. Fetch benchmark rates
    const latestSnapshot = await db.rateSnapshot.findFirst({
      orderBy: { effectiveAt: 'desc' },
    });

    const defaultGoldRate = latestSnapshot?.gold24Paise
      ? Number(latestSnapshot.gold24Paise) / 100
      : 0;
    const defaultSilverRate = latestSnapshot?.silver999Paise
      ? Number(latestSnapshot.silver999Paise) / 100
      : 0;

    const appliedGoldRate = paramGoldRate ? parseFloat(paramGoldRate) : defaultGoldRate;
    const appliedSilverRate = paramSilverRate ? parseFloat(paramSilverRate) : defaultSilverRate;

    // 2. Location 1: Vault Physical Stock (Owned and In Stock)
    const vaultItems = await db.inventoryItem.findMany({
      where: {
        status: ItemStatus.IN_STOCK,
      },
      select: {
        metal: true,
        grossWeightMg: true,
        netWeightMg: true,
        purityPpt: true,
      },
    });

    const vaultStock: MetalLocation = {
      locationName: 'Showroom Main Vault Stock',
      locationNameHi: 'शोरूम मुख्य तिजोरी स्टॉक',
      goldGrossWeightGrams: 0,
      goldNetWeightGrams: 0,
      goldFineWeightGrams: 0,
      silverGrossWeightGrams: 0,
      silverNetWeightGrams: 0,
      silverFineWeightGrams: 0,
      itemCount: vaultItems.length,
    };

    for (const it of vaultItems) {
      const grossG = (it.grossWeightMg || 0) / 1000;
      const netG = (it.netWeightMg || 0) / 1000;
      const fineG = (netG * (it.purityPpt || 916)) / 1000;

      if (it.metal === Metal.GOLD) {
        vaultStock.goldGrossWeightGrams += grossG;
        vaultStock.goldNetWeightGrams += netG;
        vaultStock.goldFineWeightGrams += fineG;
      } else {
        vaultStock.silverGrossWeightGrams += grossG;
        vaultStock.silverNetWeightGrams += netG;
        vaultStock.silverFineWeightGrams += fineG;
      }
    }

    // 3. Location 2: On-Approval Jangad (Ghar Dikhana)
    const jangadItems = await db.jangadItem.findMany({
      where: {
        status: 'WITH_CUSTOMER',
      },
      include: {
        inventoryItem: {
          select: {
            metal: true,
            purityPpt: true,
          },
        },
      },
    });

    const onApprovalJangad: MetalLocation = {
      locationName: 'Approval Out (Jangad / Ghar Dikhana)',
      locationNameHi: 'घर दिखाना (जांगड़ अनुमोदन)',
      goldGrossWeightGrams: 0,
      goldNetWeightGrams: 0,
      goldFineWeightGrams: 0,
      silverGrossWeightGrams: 0,
      silverNetWeightGrams: 0,
      silverFineWeightGrams: 0,
      itemCount: jangadItems.length,
    };

    for (const ji of jangadItems) {
      const grossG = (ji.grossWeightMg || 0) / 1000;
      const netG = (ji.netWeightMg || 0) / 1000;
      const purity = ji.inventoryItem?.purityPpt || 916;
      const fineG = (netG * purity) / 1000;

      if (ji.inventoryItem?.metal === Metal.GOLD) {
        onApprovalJangad.goldGrossWeightGrams += grossG;
        onApprovalJangad.goldNetWeightGrams += netG;
        onApprovalJangad.goldFineWeightGrams += fineG;
      } else {
        onApprovalJangad.silverGrossWeightGrams += grossG;
        onApprovalJangad.silverNetWeightGrams += netG;
        onApprovalJangad.silverFineWeightGrams += fineG;
      }
    }

    // 4. Location 3: Girvi Collateral Pledged
    const girviItems = await db.girviItem.findMany({
      where: {
        isReleased: false,
        girviLoan: {
          status: { in: [GirviStatus.ACTIVE, GirviStatus.PARTIAL, GirviStatus.OVERDUE] },
        },
      },
      select: {
        metal: true,
        grossWeightMg: true,
        netWeightMg: true,
        purity: true,
      },
    });

    const girviCollateral: MetalLocation = {
      locationName: 'Girvi Collateral Vault (Pledged)',
      locationNameHi: 'गिरवी गिरवीदार लॉकर (बंधक सोना)',
      goldGrossWeightGrams: 0,
      goldNetWeightGrams: 0,
      goldFineWeightGrams: 0,
      silverGrossWeightGrams: 0,
      silverNetWeightGrams: 0,
      silverFineWeightGrams: 0,
      itemCount: girviItems.length,
    };

    for (const gi of girviItems) {
      const grossG = (gi.grossWeightMg || 0) / 1000;
      const netG = (gi.netWeightMg || 0) / 1000;
      const metalKind = gi.metal === Metal.SILVER ? 'SILVER' : 'GOLD';
      const { purityPpt } = parsePurityToPctAndPpt(gi.purity, metalKind);
      const fineG = (netG * purityPpt) / 1000;

      if (gi.metal === Metal.SILVER) {
        girviCollateral.silverGrossWeightGrams += grossG;
        girviCollateral.silverNetWeightGrams += netG;
        girviCollateral.silverFineWeightGrams += fineG;
      } else {
        girviCollateral.goldGrossWeightGrams += grossG;
        girviCollateral.goldNetWeightGrams += netG;
        girviCollateral.goldFineWeightGrams += fineG;
      }
    }

    // 5. Location 4: Scrap / Old Gold Refinery Locker
    const scrapItems = await db.oldGoldItem.findMany({
      where: {
        status: { in: ['IN_SCRAP_LOCKER', 'SENT_TO_REFINERY'] },
      },
      select: {
        metal: true,
        grossWeightMg: true,
        netWeightMg: true,
        testedPurityPpt: true,
        fineWeightMg: true,
      },
    });

    const scrapRefineryLocker: MetalLocation = {
      locationName: 'Old Metal Scrap & Refinery Locker',
      locationNameHi: 'पुराना सोना स्क्रैप लॉकर',
      goldGrossWeightGrams: 0,
      goldNetWeightGrams: 0,
      goldFineWeightGrams: 0,
      silverGrossWeightGrams: 0,
      silverNetWeightGrams: 0,
      silverFineWeightGrams: 0,
      itemCount: scrapItems.length,
    };

    for (const si of scrapItems) {
      const grossG = (si.grossWeightMg || 0) / 1000;
      const netG = (si.netWeightMg || 0) / 1000;
      const fineG = si.fineWeightMg ? si.fineWeightMg / 1000 : (netG * (si.testedPurityPpt || 850)) / 1000;

      if (si.metal === Metal.GOLD) {
        scrapRefineryLocker.goldGrossWeightGrams += grossG;
        scrapRefineryLocker.goldNetWeightGrams += netG;
        scrapRefineryLocker.goldFineWeightGrams += fineG;
      } else {
        scrapRefineryLocker.silverGrossWeightGrams += grossG;
        scrapRefineryLocker.silverNetWeightGrams += netG;
        scrapRefineryLocker.silverFineWeightGrams += fineG;
      }
    }

    // 6. Location 5: With Karigars Workshop
    const karigarJobs = await db.karigarJobCard.findMany({
      where: {
        status: { in: ['ISSUED', 'IN_FABRICATION'] },
      },
      select: {
        metalIssuedMg: true,
        metalIssuedFineMg: true,
        finishedNetMg: true,
        scrapReturnedMg: true,
      },
    });

    const withKarigarsWorkshop: MetalLocation = {
      locationName: "Karigar Workshop (Hisab Khata)",
      locationNameHi: 'कारीगर कार्यशाला हिसाब खाता',
      goldGrossWeightGrams: 0,
      goldNetWeightGrams: 0,
      goldFineWeightGrams: 0,
      silverGrossWeightGrams: 0,
      silverNetWeightGrams: 0,
      silverFineWeightGrams: 0,
      itemCount: karigarJobs.length,
    };

    for (const kj of karigarJobs) {
      const issuedGrossG = (kj.metalIssuedMg || 0) / 1000;
      const issuedFineG = (kj.metalIssuedFineMg || 0) / 1000;
      const returnedNetG = ((kj.finishedNetMg || 0) + (kj.scrapReturnedMg || 0)) / 1000;
      const outstandingFineG = Math.max(0, issuedFineG - (returnedNetG * 0.916));

      withKarigarsWorkshop.goldGrossWeightGrams += issuedGrossG;
      withKarigarsWorkshop.goldNetWeightGrams += Math.max(0, issuedGrossG - returnedNetG);
      withKarigarsWorkshop.goldFineWeightGrams += outstandingFineG;
    }

    // 7. Location 6: Wholesaler Memo-In Approval Stock
    const memoLines = await db.memoInLine.findMany({
      where: {
        status: 'RECEIVED',
      },
      select: {
        metal: true,
        grossMg: true,
        netMg: true,
        statedPurityPpt: true,
        testedPurityPpt: true,
      },
    });

    const memoInWholesaler: MetalLocation = {
      locationName: 'Wholesaler Memo-In (On Approval Stock)',
      locationNameHi: 'थोक विक्रेता अनुमोदन स्टॉक (मेमो-इन)',
      goldGrossWeightGrams: 0,
      goldNetWeightGrams: 0,
      goldFineWeightGrams: 0,
      silverGrossWeightGrams: 0,
      silverNetWeightGrams: 0,
      silverFineWeightGrams: 0,
      itemCount: memoLines.length,
    };

    for (const ml of memoLines) {
      const grossG = (ml.grossMg || 0) / 1000;
      const netG = (ml.netMg || 0) / 1000;
      const purity = ml.testedPurityPpt || ml.statedPurityPpt || 916;
      const fineG = (netG * purity) / 1000;

      if (ml.metal === Metal.GOLD) {
        memoInWholesaler.goldGrossWeightGrams += grossG;
        memoInWholesaler.goldNetWeightGrams += netG;
        memoInWholesaler.goldFineWeightGrams += fineG;
      } else {
        memoInWholesaler.silverGrossWeightGrams += grossG;
        memoInWholesaler.silverNetWeightGrams += netG;
        memoInWholesaler.silverFineWeightGrams += fineG;
      }
    }

    // Aggregate Pure Metal Totals
    // Note: Vault Stock + Jangad + Scrap + Karigar are owned/in-custody.
    const totalPureGoldGrams =
      vaultStock.goldFineWeightGrams +
      onApprovalJangad.goldFineWeightGrams +
      scrapRefineryLocker.goldFineWeightGrams +
      withKarigarsWorkshop.goldFineWeightGrams;

    const totalPureSilverGrams =
      vaultStock.silverFineWeightGrams +
      onApprovalJangad.silverFineWeightGrams +
      scrapRefineryLocker.silverFineWeightGrams +
      withKarigarsWorkshop.silverFineWeightGrams;

    const estimatedGoldValueRupees = Math.round(totalPureGoldGrams * appliedGoldRate);
    const estimatedSilverValueRupees = Math.round(totalPureSilverGrams * appliedSilverRate);
    const totalAssetValueRupees = estimatedGoldValueRupees + estimatedSilverValueRupees;

    // Net Open Position (NOP) for Gold: Vault Owned Physical minus Customer advances/unfixed liabilities
    const netOpenPositionGoldGrams = Math.round((vaultStock.goldFineWeightGrams) * 1000) / 1000;
    const netOpenPositionValueRupees = Math.round(netOpenPositionGoldGrams * appliedGoldRate);

    const report = {
      asOfDate: new Date().toISOString(),
      appliedGoldRateRupees: appliedGoldRate,
      appliedSilverRateRupees: appliedSilverRate,
      isLiveBenchmarkRate: !paramGoldRate && !paramSilverRate,
      totalPureGoldGrams: Math.round(totalPureGoldGrams * 1000) / 1000,
      totalPureSilverGrams: Math.round(totalPureSilverGrams * 1000) / 1000,
      estimatedGoldValueRupees,
      estimatedSilverValueRupees,
      totalAssetValueRupees,
      netOpenPositionGoldGrams,
      netOpenPositionValueRupees,
      locations: {
        vaultStock,
        onApprovalJangad,
        girviCollateral,
        scrapRefineryLocker,
        withKarigarsWorkshop,
        memoInWholesaler,
      },
    };

    return NextResponse.json({ ok: true, report });
  } catch (error: any) {
    console.error('Pure Metal Balance API Error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to compute pure metal balance' },
      { status: 500 },
    );
  }
}

export const GET = guard('FINANCE_VIEW', handleGET);
