// Implements: FR-GIR-12 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §1
// What the ornaments still held are worth at the girvi rate, and the shop's lending limit.
import { db } from '@/server/db';
import { parsePurityToPctAndPpt, calculateGirviItemValuation } from '@/domain/girvi/girviValuation';
import { getLiveDashboardRates } from '@/server/services/dailyRates';
import { shopRulesFrom } from '@/domain/settings/shopRules';
import { mgToGrams } from '@/domain/weight';

export interface PledgedPiece {
  metal: string;
  purity: string;
  grossWeightMg: number;
  stoneWeightMg: number;
  isReleased: boolean;
}

export async function girviRatesAndLimit() {
  const [rates, rows] = await Promise.all([
    getLiveDashboardRates(),
    db.setting.findMany({ where: { key: { in: ['girvi.ltvLimitBp', 'shop.rules'] } } }),
  ]);
  return { rates, limitPct: shopRulesFrom(Object.fromEntries(rows.map((r) => [r.key, r.value]))).girviLtvPct };
}

/** Value of what is still held, in paise. */
export function heldValuePaise(items: PledgedPiece[], rates: { girviBenchmarkGoldPerGram: number; girviBenchmarkSilverPerGram: number }) {
  return items
    .filter((i) => !i.isReleased)
    .reduce((total, i) => {
      const metal = i.metal === 'SILVER' ? 'SILVER' : 'GOLD';
      const calc = calculateGirviItemValuation({
        metal,
        grossWeightGrams: mgToGrams(i.grossWeightMg),
        stoneDeductionGrams: mgToGrams(i.stoneWeightMg),
        purityPct: parsePurityToPctAndPpt(i.purity, metal).purityPct,
        fineRateRupeesPerGram: metal === 'SILVER' ? rates.girviBenchmarkSilverPerGram : rates.girviBenchmarkGoldPerGram,
      });
      return total + BigInt(Math.round(calc.fullMetalValueRupees * 100));
    }, 0n);
}
