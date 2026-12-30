// Implements: FR-SET-01 | Screen: S-90 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §3
// Every setting the shop can change, in one list. The screen, the checks and the save route
// are built from it. A setting belongs here only if something in the app obeys it.
import { DEFAULT_RULES } from './shopRules';
import { DEFAULT_MESSAGES } from './messages';
import { DEFAULT_BRANDING } from './branding';

export type FieldType = 'text' | 'textarea' | 'number' | 'bool' | 'select' | 'list';

export interface Field {
  id: string;
  label: string;
  type: FieldType;
  /** Where it is stored. `sub` is a name inside an object stored under `key`. */
  key: string;
  sub?: string;
  fallback: string | number | boolean | string[];
  help?: string;
  min?: number;
  max?: number;
  step?: number;
  /** Stored value = shown value × scale (percent stored as basis points: 100). */
  scale?: number;
  options?: [string, string][];
  required?: boolean;
  pattern?: RegExp;
  patternHelp?: string;
}

export interface Section {
  id: string;
  title: string;
  blurb: string;
  fields: Field[];
  links?: { href: string; label: string }[];
}

const rule = (sub: keyof typeof DEFAULT_RULES, label: string, extra: Partial<Field> = {}): Field => ({
  id: sub,
  label,
  type: 'number',
  key: 'shop.rules',
  sub,
  fallback: DEFAULT_RULES[sub] as number,
  min: 0,
  step: 0.01,
  ...extra,
});

export const SECTIONS: Section[] = [
  {
    id: 'shop',
    title: 'Shop',
    blurb: 'Printed on bills, tickets and messages.',
    fields: [
      { id: 'name', label: 'Shop name', type: 'text', key: 'shop.name', fallback: 'Narayan Jewellers', required: true },
      { id: 'address', label: 'Address', type: 'textarea', key: 'shop.address', fallback: '' },
      { id: 'phone', label: 'Phone', type: 'text', key: 'shop.phone', fallback: '', pattern: /^[0-9+ ,/-]{6,40}$/, patternHelp: 'Digits, spaces and + only' },
      {
        id: 'gstin', label: 'GSTIN', type: 'text', key: 'shop.gstin', fallback: '', help: 'Leave empty if the shop is not registered.',
        pattern: /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/, patternHelp: 'A GSTIN is 15 characters, like 27ABCDE1234F1Z5',
      },
      { id: 'bisRegNo', label: 'BIS registration number', type: 'text', key: 'shop.bisRegNo', fallback: '' },
      { id: 'upiId', label: 'UPI ID (printed on bills)', type: 'text', key: 'shop.upiId', fallback: '', pattern: /^[\w.\-]{2,}@[\w.]{2,}$/, patternHelp: 'Like name@bank' },
      { id: 'bankDetails', label: 'Bank details (printed on bills)', type: 'textarea', key: 'shop.bankDetails', fallback: '' },
    ],
  },
  {
    id: 'bills',
    title: 'Bills and papers',
    blurb: 'What is written on them.',
    fields: [
      { id: 'terms', label: 'Terms at the foot of a bill', type: 'textarea', key: 'shop.terms', fallback: '' },
      { id: 'girviShopName', label: 'Show the shop name on girvi tickets and receipts', type: 'bool', key: 'documents.branding', sub: 'girviShopName', fallback: DEFAULT_BRANDING.girviShopName },
      { id: 'vendorShopName', label: 'Show the shop name on vendor girvi slips', type: 'bool', key: 'documents.branding', sub: 'vendorShopName', fallback: DEFAULT_BRANDING.vendorShopName },
      { id: 'vendorFinancierName', label: 'Show the financier’s name on vendor girvi slips', type: 'bool', key: 'documents.branding', sub: 'vendorFinancierName', fallback: DEFAULT_BRANDING.vendorFinancierName },
      { id: 'vendorCustomerNames', label: 'Show customer names on vendor girvi slips', type: 'bool', key: 'documents.branding', sub: 'vendorCustomerNames', fallback: DEFAULT_BRANDING.vendorCustomerNames },
    ],
  },
  {
    id: 'followup',
    title: 'Follow-up',
    blurb: 'When matters appear on the work list and when the next step is due.',
    fields: [
      { id: 'girviDueSoonDays', label: 'Show a girvi this many days before its date', type: 'number', key: 'shop.rules', sub: 'girviDueSoonDays', fallback: DEFAULT_RULES.girviDueSoonDays, min: 0, max: 180, step: 1 },
      { id: 'girviUnpaidMonths', label: 'Raise a girvi with no interest for this many months', type: 'number', key: 'shop.rules', sub: 'girviUnpaidMonths', fallback: DEFAULT_RULES.girviUnpaidMonths, min: 1, max: 36, step: 1 },
      { id: 'udhariStepDays', label: 'Udhari: days late for call, promise, visit, owner', type: 'list', key: 'shop.rules', sub: 'udhariStepDays', fallback: DEFAULT_RULES.udhariStepDays.map(String), help: 'Four numbers, e.g. 3, 7, 30, 90' },
      { id: 'girviStepDays', label: 'Girvi: days past date for call, notice 1, 2, final, owner', type: 'list', key: 'shop.rules', sub: 'girviStepDays', fallback: DEFAULT_RULES.girviStepDays.map(String), help: 'Five numbers, e.g. 7, 15, 30, 60, 90' },
    ],
  },
  {
    id: 'papers',
    title: 'Bills and receipts',
    blurb: 'The language on papers, and buying back pledged ornaments.',
    fields: [
      { id: 'paperLanguage', label: 'Language on papers', type: 'select', key: 'shop.rules', sub: 'paperLanguage', fallback: DEFAULT_RULES.paperLanguage, options: [['BOTH', 'Hindi and English'], ['HI', 'Hindi'], ['EN', 'English']] },
      { id: 'buyBackReverseDays', label: 'Days a buy-back can be undone', type: 'number', key: 'shop.rules', sub: 'buyBackReverseDays', fallback: DEFAULT_RULES.buyBackReverseDays, min: 0, max: 90, step: 1 },
      { id: 'buyBackDeclarationHi', label: 'Seller’s declaration (Hindi)', type: 'textarea', key: 'shop.rules', sub: 'buyBackDeclarationHi', fallback: DEFAULT_RULES.buyBackDeclarationHi },
      { id: 'buyBackDeclarationEn', label: 'Seller’s declaration (English)', type: 'textarea', key: 'shop.rules', sub: 'buyBackDeclarationEn', fallback: DEFAULT_RULES.buyBackDeclarationEn },
    ],
  },
  {
    id: 'tax',
    title: 'Tax',
    blurb: 'GST on new bills.',
    fields: [
      { id: 'enabled', label: 'Charge GST', type: 'bool', key: 'gst.settings', sub: 'enabled', fallback: true },
      { id: 'jewelleryBp', label: 'GST on jewellery (%)', type: 'number', key: 'gst.settings', sub: 'jewelleryBp', fallback: 3, min: 0, max: 28, step: 0.1, scale: 100 },
      { id: 'gstRegime', label: 'Registration', type: 'select', key: 'tax.gstRegime', fallback: 'REGULAR', options: [['REGULAR', 'Regular: tax invoices'], ['COMPOSITION', 'Composition: bills of supply']] },
    ],
  },
  {
    id: 'selling',
    title: 'Selling and stock',
    blurb: 'Starting values at the counter, and what is checked.',
    fields: [
      rule('saleMakingGoldPerGram', 'Gold making ₹ per gram (if the item has none)'),
      rule('saleMakingSilverPerGram', 'Silver making ₹ per gram (if the item has none)'),
      rule('saleWastagePct', 'Wastage % on a new bill line', { max: 100 }),
      rule('saleHallmarkRupees', 'Hallmark fee ₹ per piece'),
      { id: 'requireRate', label: 'Do not bill without a gold or silver rate', type: 'bool', key: 'sales.requireRate', fallback: true },
      { id: 'enforceHuid', label: 'Require HUID on gold pieces (14K and above)', type: 'bool', key: 'sales.enforceHuid', fallback: false },
      { id: 'requireCost', label: 'Require a cost when adding stock', type: 'bool', key: 'stock.requireCost', fallback: false, help: 'Without a cost, profit on a piece cannot be known.' },
      { id: 'lotCategories', label: 'Categories sold by weight from a lot', type: 'list', key: 'shop.rules', sub: 'lotCategories', fallback: [], help: 'Separate with commas, e.g. Payal, Bichiya' },
      rule('trayGoldToleranceGrams', 'Gold tray may differ by (grams)', { step: 0.001, max: 100 }),
      rule('traySilverToleranceGrams', 'Silver tray may differ by (grams)', { max: 1000 }),
    ],
  },
  {
    id: 'girvi',
    title: 'Girvi',
    blurb: 'Starting values on a new loan.',
    fields: [
      { id: 'goldInterestBp', label: 'Gold interest % per month', type: 'number', key: 'girvi.goldInterestBp', fallback: DEFAULT_RULES.girviRatePct, min: 0, max: 100, step: 0.05, scale: 100 },
      { id: 'silverInterestBp', label: 'Silver interest % per month', type: 'number', key: 'girvi.silverInterestBp', fallback: DEFAULT_RULES.girviSilverRatePct, min: 0, max: 100, step: 0.05, scale: 100 },
      rule('girviInterestMode', 'Interest method', {
        type: 'select', fallback: DEFAULT_RULES.girviInterestMode,
        options: [['COMPOUND_YEARLY', 'Yearly compound'], ['COMPOUND_HALF_YEARLY', '6-month compound'], ['COMPOUND_MONTHLY', 'Monthly compound'], ['SIMPLE', 'Simple']],
      }),
      { id: 'ltvLimitBp', label: 'Warn when lending more than this % of metal value', type: 'number', key: 'girvi.ltvLimitBp', fallback: DEFAULT_RULES.girviLtvPct, min: 0, max: 100, step: 1, scale: 100 },
      { id: 'silverLtvLimitBp', label: 'The same for silver', type: 'number', key: 'girvi.silverLtvLimitBp', fallback: DEFAULT_RULES.girviSilverLtvPct, min: 0, max: 100, step: 1, scale: 100 },
    ],
  },
  {
    id: 'udhari',
    title: 'Udhari',
    blurb: 'Credit given to customers.',
    fields: [
      rule('udhariDueDays', 'Due after (days)', { step: 1, max: 3650 }),
      rule('udhariRatePct', 'Interest % per month if late', { max: 100 }),
      rule('udhariRoundOffRupees', 'Interest ₹ that staff may waive on one udhari'),
    ],
  },
  {
    id: 'vendors',
    title: 'Vendor girvi',
    blurb: 'Money borrowed against pledges.',
    fields: [
      rule('vendorRatePct', 'Vendor interest % per month', { max: 100 }),
      rule('vendorSharePct', 'Suggested vendor amount, % of the customer’s loan', { max: 100, step: 1 }),
    ],
  },
  {
    id: 'messages',
    title: 'Messages',
    blurb: 'WhatsApp text and ticket footer. {{name}}, {{due}}, {{promiseDate}}, {{loanNo}}, {{amount}}, {{date}} and {{shop}} are filled in.',
    fields: [
      { id: 'udhariReminderWa', label: 'Udhari reminder', type: 'textarea', key: 'templates', sub: 'udhariReminderWa', fallback: DEFAULT_MESSAGES.udhariReminderWa },
      { id: 'girviPledgeWa', label: 'New girvi message', type: 'textarea', key: 'templates', sub: 'girviPledgeWa', fallback: DEFAULT_MESSAGES.girviPledgeWa },
      { id: 'girviFooterHi', label: 'Footer on the girvi ticket', type: 'textarea', key: 'templates', sub: 'girviFooterHi', fallback: DEFAULT_MESSAGES.girviFooterHi },
    ],
  },
  {
    id: 'day',
    title: 'Day and cash',
    blurb: 'Closing the drawer each day.',
    fields: [
      { id: 'differenceLimit', label: 'A cash difference above ₹ needs the owner', type: 'number', key: 'day.differenceLimitRupees', fallback: 500, min: 0, step: 1 },
      { id: 'lockOnClose', label: 'Refuse new bills and money once today is closed', type: 'bool', key: 'day.lockOnClose', fallback: false, help: 'When off, a late bill is recorded and counted in the next opening cash.' },
    ],
    links: [{ href: '/daily-close', label: 'Open or close the day' }],
  },
  {
    id: 'security',
    title: 'People and security',
    blurb: 'Logins and signing out.',
    fields: [{ id: 'idleMinutes', label: 'Sign out after minutes left alone (0 = never)', type: 'number', key: 'security.idleMinutes', fallback: 30, min: 0, max: 1440, step: 1 }],
    links: [{ href: '/settings/users', label: 'Staff logins and PINs' }],
  },
  {
    id: 'data',
    title: 'Backup and data',
    blurb: 'Keep a copy. Bring in what you had before.',
    fields: [],
    links: [
      { href: '/settings/backup', label: 'Back up now' },
      { href: '/settings/opening-balances', label: 'Opening balances and old records' },
    ],
  },
];

export const sectionById = (id: string) => SECTIONS.find((s) => s.id === id);

/** The value as the screen shows it. Anything missing or of the wrong kind becomes the starting value. */
export function readField(settings: Record<string, unknown>, field: Field): string | number | boolean | string[] {
  const stored = settings[field.key];
  const raw = field.sub ? (stored as Record<string, unknown> | undefined)?.[field.sub] : stored;
  if (raw === undefined || raw === null || raw === '') return field.fallback;
  if (field.type === 'bool') return Boolean(raw);
  if (field.type === 'number') {
    const n = Number(raw);
    return Number.isFinite(n) ? n / (field.scale ?? 1) : field.fallback;
  }
  if (field.type === 'list') return Array.isArray(raw) ? raw.map(String) : field.fallback;
  return String(raw);
}

/** Check a value from the screen and turn it into what is stored. */
export function checkField(field: Field, value: unknown): { stored: unknown } | { error: string } {
  if (field.type === 'bool') return { stored: value === true || value === 'true' };
  if (field.type === 'number') {
    const n = typeof value === 'number' ? value : value === '' || value === undefined || value === null ? NaN : Number(value);
    if (!Number.isFinite(n)) return { error: 'Enter a number' };
    if (field.min !== undefined && n < field.min) return { error: `At least ${field.min}` };
    if (field.max !== undefined && n > field.max) return { error: `At most ${field.max}` };
    return { stored: field.scale ? Math.round(n * field.scale) : n };
  }
  if (field.type === 'list') {
    const list = (Array.isArray(value) ? value : String(value ?? '').split(',')).map((v) => String(v).trim()).filter(Boolean);
    return { stored: list };
  }
  const text = String(value ?? '').trim();
  if (!text) return field.required ? { error: 'This cannot be empty' } : { stored: '' };
  if (text.length > 1000) return { error: 'Too long' };
  if (field.type === 'select' && !field.options!.some(([v]) => v === text)) return { error: 'Choose from the list' };
  if (field.pattern && !field.pattern.test(field.id === 'gstin' ? text.toUpperCase() : text)) return { error: field.patternHelp ?? 'Check this' };
  return { stored: field.id === 'gstin' ? text.toUpperCase() : text };
}

/**
 * The stored keys a section's values change. Objects shared with other fields keep the
 * names this section does not show.
 */
export function applySection(settings: Record<string, unknown>, section: Section, values: Record<string, unknown>) {
  const updates: Record<string, unknown> = {};
  const errors: Record<string, string> = {};
  for (const field of section.fields) {
    if (!(field.id in values)) continue;
    const result = checkField(field, values[field.id]);
    if ('error' in result) {
      errors[field.id] = result.error;
      continue;
    }
    if (field.sub) {
      const base = (updates[field.key] ?? settings[field.key] ?? {}) as Record<string, unknown>;
      updates[field.key] = { ...base, [field.sub]: result.stored };
    } else {
      updates[field.key] = result.stored;
    }
  }
  return { updates, errors };
}
