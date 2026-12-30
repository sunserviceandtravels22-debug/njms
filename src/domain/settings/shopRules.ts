// Implements: FR-SET-01 | Screen: S-90 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §12
// The owner's own numbers. Every default here can be changed on the Settings screen.
export interface ShopRules {
  girviRatePct: number; // per month, gold
  girviSilverRatePct: number;
  girviInterestMode: 'COMPOUND_YEARLY' | 'COMPOUND_HALF_YEARLY' | 'COMPOUND_MONTHLY' | 'SIMPLE';
  girviLtvPct: number; // suggested loan as a share of metal value
  girviSilverLtvPct: number; // the same for silver; follows gold until set
  vendorRatePct: number;
  vendorSharePct: number; // suggested vendor amount as a share of the customer loan
  udhariDueDays: number;
  udhariRatePct: number;
  udhariRoundOffRupees: number; // interest staff may waive on one udhari
  trayGoldToleranceGrams: number; // difference a gold tray may show
  traySilverToleranceGrams: number;
  lotCategories: string[]; // categories sold by weight from a lot
  saleMakingGoldPerGram: number; // used when the item has no making charge of its own
  saleMakingSilverPerGram: number;
  saleWastagePct: number;
  saleHallmarkRupees: number;
}

export const DEFAULT_RULES: ShopRules = {
  girviRatePct: 1.5,
  girviSilverRatePct: 1.5,
  girviInterestMode: 'COMPOUND_YEARLY',
  girviLtvPct: 65,
  girviSilverLtvPct: 65,
  vendorRatePct: 1.25,
  vendorSharePct: 75,
  udhariDueDays: 30,
  udhariRatePct: 1.5,
  udhariRoundOffRupees: 10,
  trayGoldToleranceGrams: 0.02,
  traySilverToleranceGrams: 0.5,
  lotCategories: [],
  saleMakingGoldPerGram: 450,
  saleMakingSilverPerGram: 150,
  saleWastagePct: 5,
  saleHallmarkRupees: 45,
};

const MODES = ['COMPOUND_YEARLY', 'COMPOUND_HALF_YEARLY', 'COMPOUND_MONTHLY', 'SIMPLE'] as const;

const positive = (value: unknown, fallback: number) => {
  const n = Number(value);
  return value !== '' && value !== null && value !== undefined && Number.isFinite(n) && n >= 0 ? n : fallback;
};

/** Read the saved settings. Anything missing or unreadable falls back to the default. */
export function shopRulesFrom(settings: Record<string, unknown>): ShopRules {
  const saved = (settings['shop.rules'] ?? {}) as Partial<ShopRules>;
  const bp = (key: string, fallback: number) => (settings[key] !== undefined ? positive(settings[key], fallback * 100) / 100 : fallback);
  return {
    girviRatePct: bp('girvi.goldInterestBp', DEFAULT_RULES.girviRatePct),
    girviSilverRatePct: bp('girvi.silverInterestBp', DEFAULT_RULES.girviSilverRatePct),
    girviLtvPct: bp('girvi.ltvLimitBp', DEFAULT_RULES.girviLtvPct),
    girviSilverLtvPct: bp('girvi.silverLtvLimitBp', bp('girvi.ltvLimitBp', DEFAULT_RULES.girviLtvPct)),
    girviInterestMode: MODES.includes(saved.girviInterestMode as never) ? saved.girviInterestMode! : DEFAULT_RULES.girviInterestMode,
    vendorRatePct: positive(saved.vendorRatePct, DEFAULT_RULES.vendorRatePct),
    vendorSharePct: positive(saved.vendorSharePct, DEFAULT_RULES.vendorSharePct),
    udhariDueDays: positive(saved.udhariDueDays, DEFAULT_RULES.udhariDueDays),
    udhariRatePct: positive(saved.udhariRatePct, DEFAULT_RULES.udhariRatePct),
    udhariRoundOffRupees: positive(saved.udhariRoundOffRupees, DEFAULT_RULES.udhariRoundOffRupees),
    trayGoldToleranceGrams: positive(saved.trayGoldToleranceGrams, DEFAULT_RULES.trayGoldToleranceGrams),
    traySilverToleranceGrams: positive(saved.traySilverToleranceGrams, DEFAULT_RULES.traySilverToleranceGrams),
    lotCategories: Array.isArray(saved.lotCategories) ? saved.lotCategories.map(String) : [],
    saleMakingGoldPerGram: positive(saved.saleMakingGoldPerGram, DEFAULT_RULES.saleMakingGoldPerGram),
    saleMakingSilverPerGram: positive(saved.saleMakingSilverPerGram, DEFAULT_RULES.saleMakingSilverPerGram),
    saleWastagePct: positive(saved.saleWastagePct, DEFAULT_RULES.saleWastagePct),
    saleHallmarkRupees: positive(saved.saleHallmarkRupees, DEFAULT_RULES.saleHallmarkRupees),
  };
}

export const isLotCategory = (rules: ShopRules, category: string) =>
  rules.lotCategories.some((c) => c.trim().toLowerCase() === category.trim().toLowerCase());
