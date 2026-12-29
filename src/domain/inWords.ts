// Implements: NFR-03 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §6
// Indian grouping and words, so a large figure can be read back before it is saved.

/** "12345678.5" → "1,23,45,678.5". Keeps a trailing point while it is being typed. */
export function groupIndian(raw: string): string {
  const [whole, ...rest] = raw.split('.');
  const last3 = whole.slice(-3);
  const head = whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  const grouped = head ? `${head},${last3}` : last3;
  return rest.length ? `${grouped}.${rest.join('')}` : grouped;
}

/** What was typed, without commas: digits and at most one point with two places. */
export function plainAmount(typed: string): string {
  const cleaned = typed.replace(/[^\d.]/g, '');
  const [whole, ...rest] = cleaned.split('.');
  const head = whole.replace(/^0+(?=\d)/, '');
  return rest.length ? `${head || '0'}.${rest.join('').slice(0, 2)}` : head;
}

const ONES = [
  '', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen',
  'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen',
];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

const under100 = (n: number) => (n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]} ${ONES[n % 10]}`.trim());
const under1000 = (n: number) =>
  [n >= 100 ? `${ONES[Math.floor(n / 100)]} hundred` : '', under100(n % 100)].filter(Boolean).join(' ');

function words(n: number): string {
  const crore = Math.floor(n / 1_00_00_000);
  const lakh = Math.floor((n % 1_00_00_000) / 1_00_000);
  const thousand = Math.floor((n % 1_00_000) / 1000);
  return [
    crore ? `${words(crore)} crore` : '',
    lakh ? `${under100(lakh)} lakh` : '',
    thousand ? `${under100(thousand)} thousand` : '',
    under1000(n % 1000),
  ]
    .filter(Boolean)
    .join(' ');
}

/** Rupees in words, Indian style. Empty for nothing or for figures too large to say safely. */
export function rupeesInWords(amount: string | number): string {
  const value = Number(amount);
  if (!Number.isFinite(value) || value <= 0 || value >= 1e13) return '';
  const rupees = Math.floor(value);
  const paise = Math.round((value - rupees) * 100);
  const text = [rupees ? `${words(rupees)} ${rupees === 1 ? 'rupee' : 'rupees'}` : '', paise ? `${under100(paise)} paise` : ''].filter(Boolean).join(' and ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}
