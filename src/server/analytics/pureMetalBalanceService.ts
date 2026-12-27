import { db } from '@/server/db';
import { Metal } from '@prisma/client';
import { calculateFineWeightMg } from '@/domain/inventory/bhaoKatna';

export interface LocationMetalBalance {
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

export interface PureMetalBalanceReport {
  asOfDate: string;
  appliedGoldRateRupees: number;
  appliedSilverRateRupees: number;
  isLiveBenchmarkRate: boolean;
  totalPureGoldGrams: number;
  totalPureSilverGrams: number;
  estimatedGoldValueRupees: number;
  estimatedSilverValueRupees: number;
  totalAssetValueRupees: number;
  netOpenPositionGoldGrams: number;
  netOpenPositionValueRupees: number;
  locations: {
    vaultStock: LocationMetalBalance;
    onApprovalJangad: LocationMetalBalance;
    girviCollateral: LocationMetalBalance;
    scrapRefineryLocker: LocationMetalBalance;
    withKarigarsWorkshop: LocationMetalBalance;
    memoInWholesaler: LocationMetalBalance;
  };
}

export async function getPureMetalBalance(
  goldRateInput?: number,
  silverRateInput?: number
): Promise<PureMetalBalanceReport> {
  // 1. Check live benchmark rate snapshot from Rate Desk
  let effectiveGoldRate = goldRateInput && goldRateInput > 0 ? goldRateInput : 0;
  let effectiveSilverRate = silverRateInput && silverRateInput > 0 ? silverRateInput : 0;
  let isLiveBenchmark = false;

  if (!effectiveGoldRate || !effectiveSilverRate) {
    try {
      const latestSnapshot = await db.rateSnapshot.findFirst({
        orderBy: { effectiveAt: 'desc' },
      });
      if (latestSnapshot) {
        if (!effectiveGoldRate && latestSnapshot.gold24Paise) {
          effectiveGoldRate = Math.round(Number(latestSnapshot.gold24Paise) / 100);
          isLiveBenchmark = true;
        }
        if (!effectiveSilverRate && latestSnapshot.silver999Paise) {
          effectiveSilverRate = Math.round(Number(latestSnapshot.silver999Paise) / 100);
          isLiveBenchmark = true;
        }
      }
    } catch (e) {
      console.warn('Unable to query RateSnapshot, fallback to defaults', e);
    }
  }

  // Fallback if still unset
  if (!effectiveGoldRate) effectiveGoldRate = 7500;
  if (!effectiveSilverRate) effectiveSilverRate = 90;

  // 2. Fetch live data across 6 nodes + liabilities in parallel
  const [inStockItems, jangadItems, girviItems, scrapItems, karigarIssues, memoInLines, openRateLots] =
    await Promise.all([
      // 1. Vault Certified Stock
      db.inventoryItem.findMany({
        where: { status: 'IN_STOCK' },
        select: { metal: true, purityPpt: true, grossWeightMg: true, netWeightMg: true },
      }),

      // 2. On Approval (Jangad)
      db.jangadItem.findMany({
        where: { status: 'WITH_CUSTOMER' },
        include: {
          inventoryItem: { select: { metal: true, purityPpt: true } },
        },
      }),

      // 3. Girvi Collateral
      db.girviItem.findMany({
        where: { isReleased: false },
        select: { metal: true, purity: true, grossWeightMg: true, netWeightMg: true },
      }),

      // 4. Old Gold Scrap
      db.oldGoldItem.findMany({
        where: { status: 'IN_SCRAP_LOCKER' },
        select: { metal: true, testedPurityPpt: true, fineWeightMg: true, grossWeightMg: true, netWeightMg: true },
      }),

      // 5. With Karigars
      db.metalIssueLedger.findMany({
        select: { direction: true, metal: true, purityPpt: true, weightMg: true, fineWeightMg: true },
      }),

      // 6. Wholesaler Approval (Memo-In)
      db.memoInLine.findMany({
        where: { status: 'RECEIVED' },
        select: { grossMg: true, netMg: true, touchPpt: true },
      }),

      // 7. Rate-open floating purchase lots (NOP liabilities)
      db.purchaseLot.findMany({
        where: { status: 'RATE_OPEN' },
        select: { openFineMg: true },
      }),
    ]);

  // Helper accumulator
  const createBalance = (name: string, nameHi: string): LocationMetalBalance => ({
    locationName: name,
    locationNameHi: nameHi,
    goldGrossWeightGrams: 0,
    goldNetWeightGrams: 0,
    goldFineWeightGrams: 0,
    silverGrossWeightGrams: 0,
    silverNetWeightGrams: 0,
    silverFineWeightGrams: 0,
    itemCount: 0,
  });

  // 1. Vault Certified Stock
  const vault = createBalance('Vault Certified Stock', 'तिजोरी प्रमाणित स्टॉक');
  for (const it of inStockItems) {
    vault.itemCount++;
    const fineMg = calculateFineWeightMg(it.netWeightMg, it.purityPpt);
    if (it.metal === Metal.GOLD) {
      vault.goldGrossWeightGrams += it.grossWeightMg / 1000;
      vault.goldNetWeightGrams += it.netWeightMg / 1000;
      vault.goldFineWeightGrams += fineMg / 1000;
    } else {
      vault.silverGrossWeightGrams += it.grossWeightMg / 1000;
      vault.silverNetWeightGrams += it.netWeightMg / 1000;
      vault.silverFineWeightGrams += fineMg / 1000;
    }
  }

  // 2. On Approval Jangad
  const jangad = createBalance('On Approval (Ghar Dikhana)', 'घर दिखाना / जांगड़ स्टॉक');
  for (const it of jangadItems) {
    jangad.itemCount++;
    const fineMg = calculateFineWeightMg(it.netWeightMg, it.inventoryItem.purityPpt);
    if (it.inventoryItem.metal === Metal.GOLD) {
      jangad.goldGrossWeightGrams += it.grossWeightMg / 1000;
      jangad.goldNetWeightGrams += it.netWeightMg / 1000;
      jangad.goldFineWeightGrams += fineMg / 1000;
    } else {
      jangad.silverGrossWeightGrams += it.grossWeightMg / 1000;
      jangad.silverNetWeightGrams += it.netWeightMg / 1000;
      jangad.silverFineWeightGrams += fineMg / 1000;
    }
  }

  // 3. Girvi Collateral
  const girvi = createBalance('Pledged Girvi Collateral', 'गिरवी बंधक आभूषण');
  for (const it of girviItems) {
    girvi.itemCount++;
    const purityPpt = it.purity.includes('18') ? 750 : it.purity.includes('24') ? 1000 : 916;
    const fineMg = calculateFineWeightMg(it.netWeightMg, purityPpt);
    if (it.metal === Metal.GOLD) {
      girvi.goldGrossWeightGrams += it.grossWeightMg / 1000;
      girvi.goldNetWeightGrams += it.netWeightMg / 1000;
      girvi.goldFineWeightGrams += fineMg / 1000;
    } else {
      girvi.silverGrossWeightGrams += it.grossWeightMg / 1000;
      girvi.silverNetWeightGrams += it.netWeightMg / 1000;
      girvi.silverFineWeightGrams += fineMg / 1000;
    }
  }

  // 4. Old Gold Scrap
  const scrap = createBalance('Scrap & Melt Refinery Locker', 'पुराना सोना स्क्रैप लॉकर');
  for (const it of scrapItems) {
    scrap.itemCount++;
    const fineMg = it.fineWeightMg;
    if (it.metal === 'GOLD') {
      scrap.goldGrossWeightGrams += it.grossWeightMg / 1000;
      scrap.goldNetWeightGrams += it.netWeightMg / 1000;
      scrap.goldFineWeightGrams += fineMg / 1000;
    } else {
      scrap.silverGrossWeightGrams += it.grossWeightMg / 1000;
      scrap.silverNetWeightGrams += it.netWeightMg / 1000;
      scrap.silverFineWeightGrams += fineMg / 1000;
    }
  }

  // 5. With Karigars
  const karigar = createBalance('With Karigars (Workshop)', 'कारीगर वर्कशॉप चालू काम');
  for (const l of karigarIssues) {
    karigar.itemCount++;
    const mult = l.direction === 'OUT' ? 1 : -1;
    const wtG = (l.weightMg * mult) / 1000;
    const fineG = (l.fineWeightMg * mult) / 1000;
    if (l.metal === Metal.GOLD) {
      karigar.goldGrossWeightGrams += wtG;
      karigar.goldNetWeightGrams += wtG;
      karigar.goldFineWeightGrams += fineG;
    } else {
      karigar.silverGrossWeightGrams += wtG;
      karigar.silverNetWeightGrams += wtG;
      karigar.silverFineWeightGrams += fineG;
    }
  }

  // 6. Wholesaler Approval (Memo-In)
  const memoIn = createBalance('Wholesaler Memo-In (Consignment)', 'थोक विक्रेता कच्ची आवक (मेमो)');
  for (const m of memoInLines) {
    memoIn.itemCount++;
    const fineMg = calculateFineWeightMg(m.netMg, m.touchPpt);
    memoIn.goldGrossWeightGrams += m.grossMg / 1000;
    memoIn.goldNetWeightGrams += m.netMg / 1000;
    memoIn.goldFineWeightGrams += fineMg / 1000;
  }

  // Round all numbers to 3 decimals
  const roundLoc = (loc: LocationMetalBalance) => {
    loc.goldGrossWeightGrams = Number(loc.goldGrossWeightGrams.toFixed(3));
    loc.goldNetWeightGrams = Number(loc.goldNetWeightGrams.toFixed(3));
    loc.goldFineWeightGrams = Number(loc.goldFineWeightGrams.toFixed(3));
    loc.silverGrossWeightGrams = Number(loc.silverGrossWeightGrams.toFixed(3));
    loc.silverNetWeightGrams = Number(loc.silverNetWeightGrams.toFixed(3));
    loc.silverFineWeightGrams = Number(loc.silverFineWeightGrams.toFixed(3));
  };

  [vault, jangad, girvi, scrap, karigar, memoIn].forEach(roundLoc);

  const totalPureGoldGrams = Number(
    (
      vault.goldFineWeightGrams +
      jangad.goldFineWeightGrams +
      girvi.goldFineWeightGrams +
      scrap.goldFineWeightGrams +
      karigar.goldFineWeightGrams +
      memoIn.goldFineWeightGrams
    ).toFixed(3)
  );

  const totalPureSilverGrams = Number(
    (
      vault.silverFineWeightGrams +
      jangad.silverFineWeightGrams +
      girvi.silverFineWeightGrams +
      scrap.silverFineWeightGrams +
      karigar.silverFineWeightGrams
    ).toFixed(3)
  );

  const estimatedGoldValueRupees = Math.round(totalPureGoldGrams * effectiveGoldRate);
  const estimatedSilverValueRupees = Math.round(totalPureSilverGrams * effectiveSilverRate);
  const totalAssetValueRupees = estimatedGoldValueRupees + estimatedSilverValueRupees;

  // 3. Compute Net Open Position (NOP):
  // Owned Gold = Vault + Jangad + Scrap + Karigar
  // Gold Liabilities = Rate-Open Floating purchases
  const ownedPureGoldGrams =
    vault.goldFineWeightGrams +
    jangad.goldFineWeightGrams +
    scrap.goldFineWeightGrams +
    karigar.goldFineWeightGrams;

  const openFineLiabilityGrams = openRateLots.reduce((acc, curr) => acc + curr.openFineMg / 1000, 0);
  const netOpenPositionGoldGrams = Number((ownedPureGoldGrams - openFineLiabilityGrams).toFixed(3));
  const netOpenPositionValueRupees = Math.round(netOpenPositionGoldGrams * effectiveGoldRate);

  return {
    asOfDate: new Date().toISOString(),
    appliedGoldRateRupees: effectiveGoldRate,
    appliedSilverRateRupees: effectiveSilverRate,
    isLiveBenchmarkRate: isLiveBenchmark,
    totalPureGoldGrams,
    totalPureSilverGrams,
    estimatedGoldValueRupees,
    estimatedSilverValueRupees,
    totalAssetValueRupees,
    netOpenPositionGoldGrams,
    netOpenPositionValueRupees,
    locations: {
      vaultStock: vault,
      onApprovalJangad: jangad,
      girviCollateral: girvi,
      scrapRefineryLocker: scrap,
      withKarigarsWorkshop: karigar,
      memoInWholesaler: memoIn,
    },
  };
}
