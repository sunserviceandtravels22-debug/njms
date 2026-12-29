// Implements: FR-POS-02 | Screen: S-30 | Doc: docs/plans/2026-12-29-part1-wholesaler-metal-billing-plan.md §7
// The selling rate for a purity. A saved rate is used as it is; otherwise it is worked out
// from the 24K gold or 999 silver rate. No saved rate at all means 0, never a made-up one.

export interface DayRates {
  gold24: number;
  gold22: number;
  gold18: number;
  gold14: number;
  silver999: number;
  silver925: number;
}

export const NO_RATES: DayRates = { gold24: 0, gold22: 0, gold18: 0, gold14: 0, silver999: 0, silver925: 0 };

const near = (ppt: number, mark: number) => Math.abs(ppt - mark) <= 2;
const share = (rate: number, ppt: number) => Math.round((rate * ppt * 100) / 999) / 100;

export function rateForPurity(metal: string, purityPpt: number, rates: DayRates): number {
  if (metal === 'SILVER') {
    if (purityPpt >= 995) return rates.silver999;
    if (near(purityPpt, 925) && rates.silver925) return rates.silver925;
    return share(rates.silver999, purityPpt);
  }
  if (purityPpt >= 995) return rates.gold24;
  if (near(purityPpt, 916) && rates.gold22) return rates.gold22;
  if (near(purityPpt, 750) && rates.gold18) return rates.gold18;
  if (near(purityPpt, 585) && rates.gold14) return rates.gold14;
  return share(rates.gold24, purityPpt);
}
