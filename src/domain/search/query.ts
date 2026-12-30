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

/** How many letters differ between what was typed and the nearest word, or words, of a name. */
export function closeness(typed: string, name: string) {
  const a = typed.toLowerCase();
  const distance = (b: string) => {
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const next = [i];
      for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      row = next;
    }
    return row[b.length];
  };
  const full = name.toLowerCase();
  return Math.min(distance(full), ...full.split(/\s+/).map(distance));
}
