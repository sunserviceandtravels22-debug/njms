// Implements: FR-PLT-05 | Screen: S-81 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §10
// Turns a log entry into a sentence a shopkeeper can read, and says which part of the shop
// it belongs to and whether it deserves a second look.

export type Area = 'Sales' | 'Udhari' | 'Girvi' | 'Vendor girvi' | 'Stock' | 'Cash and day' | 'Wholesalers' | 'Customers' | 'Settings' | 'Sign-ins' | 'Rates' | 'Data' | 'Other';

/** First match wins, so the narrower words come first. */
export const AREA_WORDS: [Area, RegExp][] = [
  ['Sign-ins', /LOGIN|LOGOUT|\bPIN|_PIN|USER|SESSION/],
  ['Settings', /SETTING|TEMPLATE/],
  ['Vendor girvi', /REPLEDGE|PACKET|CUSTODY/],
  ['Girvi', /GIRVI/],
  ['Udhari', /UDHARI|KHATA|PROMISSORY|CREDIT_PART|CUSTOMER_?CREDIT|COLLECT_CUSTOMER/],
  ['Stock', /STOCK|INVENTORY|ITEM|TRAY|HALLMARK|SKU|MEMO|JANGAD|BARCODE|SALE_ITEM/],
  ['Sales', /SALE|INVOICE|BILL|ORDER|ESTIMATE|COST_ENTERED/],
  ['Wholesalers', /SUPPLIER|WHOLESAL|PARTNER|VENDOR|PURCHASE|REFINERY|TOUCH/],
  ['Cash and day', /CASH|PAYMENT|DAY|CHEQUE|BANK|RECEIPT|RECONCIL/],
  ['Rates', /RATE|SNAPSHOT/],
  ['Data', /BACKUP|EXPORT|IMPORT|OPENING/],
  ['Customers', /CUSTOMER/],
];

export const areaOf = (action: string, entityType: string): Area => {
  const text = `${action} ${entityType}`.toUpperCase();
  return AREA_WORDS.find(([, words]) => words.test(text))?.[0] ?? 'Other';
};

/** What the person did, in the past tense. */
const DID: Record<string, string> = {
  LOGIN_SUCCESS: 'signed in',
  LOGIN_FAILED: 'failed to sign in',
  LOGOUT: 'signed out',
  CASH_ENTRY_ADDED: 'entered money',
  CASH_ENTRY_REVERSED: 'reversed a cash entry',
  CASH_MOVED: 'moved money',
  RECEIPT_SETTLED: 'marked a receipt as arrived in the bank',
  DAY_OPENED: 'opened the day',
  DAY_CLOSED: 'closed the day',
  DAY_REOPENED: 'reopened a day',
  UDHARI_PAYMENT: 'took an udhari payment',
  UDHARI_PAYMENT_REVERSED: 'reversed an udhari receipt',
  UDHARI_TERMS_CHANGED: 'changed udhari terms',
  UDHARI_WRITTEN_OFF: 'wrote off an udhari',
  UDHARI_RECOVERED: 'recovered written-off udhari',
  CREATE_PROMISSORY_CREDIT: 'gave udhari',
  CREATE_INVENTORY_ITEM: 'added a piece to stock',
  UPDATE_INVENTORY_ITEM: 'changed a piece in stock',
  DELETE_INVENTORY_ITEM: 'removed a piece from stock',
  BULK_DELETE_INVENTORY: 'removed several pieces from stock',
  STOCK_ADDED_MANY: 'added many pieces to stock',
  STOCK_BATCH_REMOVED: 'took back a batch of stock',
  TRAY_WEIGHED: 'weighed a tray',
  TRAY_DIFFERENCE_ACCEPTED: 'accepted a tray difference',
  ITEM_MARKED_MISSING: 'marked a piece missing',
  COST_ENTERED: 'entered the cost of a sold piece',
  UPDATE_SETTING: 'changed a setting',
};

export const didWhat = (action: string) => DID[action] ?? action.toLowerCase().replace(/_/g, ' ');

const LABELS: Record<string, string> = {
  amount: 'Amount', amountRupees: 'Amount', received: 'Received', principal: 'Principal', principalRupees: 'Principal', interest: 'Interest',
  waived: 'Waived', advance: 'Advance', cost: 'Cost', expected: 'Expected', counted: 'Counted', difference: 'Difference', charge: 'Charge',
  invoiceNo: 'Bill', bill: 'Bill', creditNo: 'Udhari', receiptNo: 'Receipt', loanNo: 'Girvi', tagNo: 'Tag', name: 'Name', item: 'Item',
  customerName: 'Customer', party: 'Who', note: 'Note', reason: 'Reason', direction: 'In or out', mode: 'Paid by', purpose: 'For',
  status: 'Status', date: 'Date', netWeightGrams: 'Net weight (g)', grossWeightGrams: 'Gross weight (g)', grossGrams: 'Gross weight (g)',
  ratePerMonthPct: 'Rate % a month', compoundingMode: 'Interest method', promiseDate: 'Due date', gracePeriodDays: 'Grace days',
  interestStartTrigger: 'Interest from', chargeInterestIfOverdue: 'Charges interest', pieces: 'Pieces', source: 'From', tray: 'Tray',
  scaleGrams: 'Scale (g)', expectedGrams: 'Should weigh (g)', differenceGrams: 'Difference (g)', section: 'Section', value: 'Value',
  state: 'State', firstTag: 'First tag', lastTag: 'Last tag', remainingPrincipalRupees: 'Principal left', writtenOffRupees: 'Written off',
};
const MONEY = /^(amount|amountRupees|received|principal|principalRupees|interest|waived|advance|cost|expected|counted|difference|charge|principalPaidRupees|interestPaidRupees|remainingPrincipalRupees|writtenOffRupees|collectedRupees)$/;
const HIDDEN = /^(id|.*Id|.*ById|hash|passwordHash|pinHash)$/;
export const COST_WORDS = /cost|profit|margin/i;

export const labelOf = (key: string) => LABELS[key] ?? key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());

export function show(key: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (MONEY.test(key) && !Number.isNaN(Number(value))) return `₹${Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
  if (typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>)
      .filter(([k]) => !HIDDEN.test(k))
      .map(([k, v]) => `${labelOf(k)} ${show(k, v)}`)
      .join(', ');
  }
  return String(value).replace(/_/g, ' ').slice(0, 200);
}

export interface Change {
  label: string;
  before: string;
  after: string;
}

const asObject = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** Before and after, side by side, in plain words. Cost and profit are left out for those who may not see them. */
export function changesOf(before: unknown, after: unknown, seesCost: boolean): Change[] {
  const a = asObject(before);
  const b = asObject(after);
  return [...new Set([...Object.keys(a), ...Object.keys(b)])]
    .filter((k) => !HIDDEN.test(k) && (seesCost || !COST_WORDS.test(k)))
    .map((k) => ({ label: labelOf(k), before: k in a ? show(k, a[k]) : '', after: k in b ? show(k, b[k]) : '' }))
    .filter((c) => c.before !== c.after);
}

/** The words that identify what was touched: a bill, a tag, a name. */
export function subjectOf(after: unknown, before: unknown): string {
  const d = { ...asObject(before), ...asObject(after) };
  const parts = [
    d.invoiceNo ?? d.bill,
    d.creditNo,
    d.loanNo,
    d.tagNo,
    d.name ?? d.item ?? d.customerName ?? d.party ?? d.tray,
    d.amount ?? d.amountRupees ?? d.received ?? d.principalRupees,
  ];
  return parts
    .map((v, i) => (v === undefined || v === null || v === '' ? '' : i === 5 ? show('amount', v) : String(v)))
    .filter(Boolean)
    .join(' · ');
}

const IMPORTANT = /REVERS|CANCEL|VOID|DELETE|REMOVE|WRITTEN|WRITE_OFF|WAIVE|MISSING|REOPEN|SETTING|FAIL|BOUNCE|COST_ENTERED|TERMS|DIFFERENCE|_PIN|BACKUP|EXPORT/;
export const IMPORTANT_WORDS = IMPORTANT;
export const isImportant = (action: string, severity: string) => severity !== 'INFO' || IMPORTANT.test(action.toUpperCase());

/** Where to open the thing the entry is about. */
export function linkFor(entityType: string, entityId: string, after: unknown): string | null {
  const t = entityType.toUpperCase();
  const d = asObject(after);
  if (/INVENTORY_?ITEM$/.test(t)) return `/inventory/${entityId}`;
  if (t === 'CUSTOMER') return `/customers/${entityId}`;
  if (/CREDIT/.test(t)) return '/credit';
  if (t === 'BUSINESS_DAY') return '/daily-close';
  if (t === 'PAYMENT') return '/cashbook';
  if (/SALE/.test(t)) return d.bill || d.invoiceNo ? `/sales?search=${encodeURIComponent(String(d.bill ?? d.invoiceNo))}` : '/sales';
  if (/GIRVI/.test(t)) return '/girvi';
  if (t === 'SETTING') return '/settings';
  if (/TRAY/.test(t)) return '/inventory/metal-command';
  return null;
}
