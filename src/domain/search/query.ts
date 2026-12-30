// Implements: FR-SRC-01 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §8
// What was typed: a phone number however it was written, or words in any order.

export interface SearchQuery {
  words: string[];
  /** The last ten digits (or fewer) when the whole query is a phone number */
  phone: string | null;
}

export function parseQuery(q: string): SearchQuery {
  const text = q.trim();
  const digits = text.replace(/\D/g, '');
  if (/^[+\d\s()-]+$/.test(text) && digits.length >= 4) {
    const local = digits.length > 10 ? digits.slice(-10) : digits;
    return { words: [local], phone: local };
  }
  return { words: text.split(/\s+/).filter(Boolean).slice(0, 5), phone: null };
}
