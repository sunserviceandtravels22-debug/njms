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
  totalPureGoldGrams: number;
  totalPureSilverGrams: number;
  estimatedGoldValueRupees: number;
  estimatedSilverValueRupees: number;
  totalAssetValueRupees: number;
  locations: {
    vaultStock: LocationMetalBalance;
    onApprovalJangad: LocationMetalBalance;
    girviCollateral: LocationMetalBalance;
    scrapRefineryLocker: LocationMetalBalance;
    withKarigarsWorkshop: LocationMetalBalance;
  };
}

export async function getPureMetalBalance(goldRatePerGramRupees: number = 7500, silverRatePerGramRupees: number = 90): Promise<PureMetalBalanceReport> {
  const [inStockItems, jangadItems, girviItems, scrapItems, karigarIssues] = await Promise.all([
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

  // Round all numbers to 3 decimals
  const roundLoc = (loc: LocationMetalBalance) => {
    loc.goldGrossWeightGrams = Number(loc.goldGrossWeightGrams.toFixed(3));
    loc.goldNetWeightGrams = Number(loc.goldNetWeightGrams.toFixed(3));
    loc.goldFineWeightGrams = Number(loc.goldFineWeightGrams.toFixed(3));
    loc.silverGrossWeightGrams = Number(loc.silverGrossWeightGrams.toFixed(3));
    loc.silverNetWeightGrams = Number(loc.silverNetWeightGrams.toFixed(3));
    loc.silverFineWeightGrams = Number(loc.silverFineWeightGrams.toFixed(3));
  };

  [vault, jangad, girvi, scrap, karigar].forEach(roundLoc);

  const totalPureGoldGrams = Number(
    (
      vault.goldFineWeightGrams +
      jangad.goldFineWeightGrams +
      girvi.goldFineWeightGrams +
      scrap.goldFineWeightGrams +
      karigar.goldFineWeightGrams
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

  const estimatedGoldValueRupees = Math.round(totalPureGoldGrams * goldRatePerGramRupees);
  const estimatedSilverValueRupees = Math.round(totalPureSilverGrams * silverRatePerGramRupees);
  const totalAssetValueRupees = estimatedGoldValueRupees + estimatedSilverValueRupees;

  return {
    asOfDate: new Date().toISOString(),
    totalPureGoldGrams,
    totalPureSilverGrams,
    estimatedGoldValueRupees,
    estimatedSilverValueRupees,
    totalAssetValueRupees,
    locations: {
      vaultStock: vault,
      onApprovalJangad: jangad,
      girviCollateral: girvi,
      scrapRefineryLocker: scrap,
      withKarigarsWorkshop: karigar,
    },
  };
}
