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
  paperLanguage: 'BOTH' | 'HI' | 'EN';
  buyBackReverseDays: number; // how long a purchase of pledged ornaments can be undone
  buyBackDeclarationHi: string;
  buyBackDeclarationEn: string;
  girviDueSoonDays: number; // a girvi shows on the work list this long before its date
  girviUnpaidMonths: number; // months without interest before it is raised
  udhariStepDays: number[]; // days late at which the next follow-up step is due
  girviStepDays: number[];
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
  paperLanguage: 'BOTH',
  buyBackReverseDays: 7,
  buyBackDeclarationHi: 'मैं अपनी इच्छा से ये गहने बेच रहा/रही हूँ। ये मेरे हैं और इन पर किसी और का दावा नहीं है। इस गिरवी का हिसाब ऊपर लिखे अनुसार तय हुआ।',
  buyBackDeclarationEn: 'I am selling these ornaments of my own will. They are mine and no one else has a claim on them. The loan is settled as written above.',
  girviDueSoonDays: 30,
  girviUnpaidMonths: 6,
  udhariStepDays: [3, 7, 30, 90],
  girviStepDays: [7, 15, 30, 60, 90],
};

const MODES = ['COMPOUND_YEARLY', 'COMPOUND_HALF_YEARLY', 'COMPOUND_MONTHLY', 'SIMPLE'] as const;

const positive = (value: unknown, fallback: number) => {
  const n = Number(value);
  return value !== '' && value !== null && value !== undefined && Number.isFinite(n) && n >= 0 ? n : fallback;
};

const days = (value: unknown, fallback: number[]) => {
  const list = (Array.isArray(value) ? value : []).map(Number).filter((n) => Number.isInteger(n) && n > 0);
  return list.length ? list.sort((a, b) => a - b) : fallback;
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
    paperLanguage: saved.paperLanguage === 'HI' || saved.paperLanguage === 'EN' ? saved.paperLanguage : 'BOTH',
    buyBackReverseDays: positive(saved.buyBackReverseDays, DEFAULT_RULES.buyBackReverseDays),
    buyBackDeclarationHi: String(saved.buyBackDeclarationHi || DEFAULT_RULES.buyBackDeclarationHi),
    buyBackDeclarationEn: String(saved.buyBackDeclarationEn || DEFAULT_RULES.buyBackDeclarationEn),
    girviDueSoonDays: positive(saved.girviDueSoonDays, DEFAULT_RULES.girviDueSoonDays),
    girviUnpaidMonths: positive(saved.girviUnpaidMonths, DEFAULT_RULES.girviUnpaidMonths),
    udhariStepDays: days(saved.udhariStepDays, DEFAULT_RULES.udhariStepDays),
    girviStepDays: days(saved.girviStepDays, DEFAULT_RULES.girviStepDays),
  };
}

export const isLotCategory = (rules: ShopRules, category: string) =>
  rules.lotCategories.some((c) => c.trim().toLowerCase() === category.trim().toLowerCase());
