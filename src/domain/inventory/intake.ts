// Implements: FR-INV-02 | Screen: S-22 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §7
// What a piece needs before it can go into stock. The screen shows these errors beside
// the row, and the server refuses on the same rules.

export const SOURCES = [
  { key: 'PAID', label: 'Bought and paid', account: null }, // cash or bank
  { key: 'OPENING', label: 'Already had it (opening stock)', account: '2501' },
  { key: 'OLD_METAL', label: 'Remade from old metal', account: '1008' },
  { key: 'KARIGAR', label: 'Back from a karigar', account: '1011' },
  { key: 'CREDIT', label: 'Bought, to be paid later', account: '2001' },
] as const;

export type SourceKey = (typeof SOURCES)[number]['key'];

export const sourceByKey = (key: string) => SOURCES.find((s) => s.key === key);

export interface PieceDraft {
  name: string;
  category: string;
  metal: 'GOLD' | 'SILVER';
  purityPpt: number | string;
  grossGrams: number | string;
  stoneGrams?: number | string;
  quantity?: number | string;
  huid?: string;
  costRupees?: number | string;
  makingType?: 'PER_GRAM' | 'PERCENT' | 'FLAT';
  makingRupees?: number | string;
}

export interface Piece {
  name: string;
  category: string;
  metal: 'GOLD' | 'SILVER';
  purityPpt: number;
  grossMg: number;
  stoneMg: number;
  netMg: number;
  quantity: number;
  huid: string | null;
  costPaise: bigint | null;
  makingType: 'PER_GRAM' | 'PERCENT' | 'FLAT';
  makingPaise: bigint;
}

const MAX_MG = 2_000_000_000; // 2,000 kg: the most one line can hold
const num = (v: unknown) => (v === '' || v === undefined || v === null ? NaN : Number(v));

export function checkPiece(d: PieceDraft): { piece: Piece } | { error: string } {
  const name = String(d.name ?? '').trim();
  const category = String(d.category ?? '').trim();
  if (!category) return { error: 'Choose a category' };
  if (d.metal !== 'GOLD' && d.metal !== 'SILVER') return { error: 'Choose gold or silver' };
  const purityPpt = num(d.purityPpt);
  if (!Number.isInteger(purityPpt) || purityPpt < 1 || purityPpt > 1000) return { error: 'Purity must be between 1 and 1000' };
  const gross = num(d.grossGrams);
  if (!(gross > 0)) return { error: 'Enter the gross weight' };
  const grossMg = Math.round(gross * 1000);
  if (grossMg > MAX_MG) return { error: 'That weight is too large for one line. Check the grams.' };
  const stone = num(d.stoneGrams);
  const stoneMg = Number.isNaN(stone) ? 0 : Math.round(stone * 1000);
  if (stoneMg < 0) return { error: 'Stone weight cannot be negative' };
  if (stoneMg >= grossMg) return { error: 'Stones cannot weigh as much as the whole piece' };
  const q = num(d.quantity);
  const quantity = Number.isNaN(q) ? 1 : q;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100_000) return { error: 'Pieces must be a whole number' };
  const huid = String(d.huid ?? '').trim().toUpperCase() || null;
  if (huid && !/^[A-Z0-9]{6}$/.test(huid)) return { error: 'A HUID is 6 letters or numbers' };
  if (huid && quantity > 1) return { error: 'A HUID belongs to one piece. Add these one at a time.' };
  const cost = num(d.costRupees);
  if (!Number.isNaN(cost) && (cost < 0 || cost > 1e12)) return { error: 'Check the cost' };
  const making = num(d.makingRupees);
  if (!Number.isNaN(making) && making < 0) return { error: 'Making cannot be negative' };

  return {
    piece: {
      name: name || category,
      category,
      metal: d.metal,
      purityPpt,
      grossMg,
      stoneMg,
      netMg: grossMg - stoneMg,
      quantity,
      huid,
      costPaise: Number.isNaN(cost) || cost === 0 ? null : BigInt(Math.round(cost * 100)),
      makingType: d.makingType ?? 'PER_GRAM',
      makingPaise: Number.isNaN(making) ? 0n : BigInt(Math.round(making * 100)),
    },
  };
}

/** The same HUID twice in one batch. Returns the row numbers (from 0) that repeat an earlier one. */
export function repeatedHuids(rows: { huid?: string | null }[]) {
  const seen = new Set<string>();
  const repeats: number[] = [];
  rows.forEach((r, i) => {
    const huid = r.huid?.trim().toUpperCase();
    if (!huid) return;
    if (seen.has(huid)) repeats.push(i);
    seen.add(huid);
  });
  return repeats;
}

/**
 * Rows copied from a spreadsheet. Tab-separated as spreadsheets copy them, or comma-separated
 * with quotes. A first line of headings decides the columns; without one the order is
 * name, gross, stone, HUID, cost.
 */
export function parsePasted(text: string) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return [];
  const tab = lines[0].includes('\t');
  const split = (line: string) => {
    if (tab) return line.split('\t').map((c) => c.trim());
    const cells: string[] = [];
    let cell = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"' && quoted && line[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = !quoted;
      else if (ch === ',' && !quoted) {
        cells.push(cell.trim());
        cell = '';
      } else cell += ch;
    }
    cells.push(cell.trim());
    return cells;
  };
  const known: Record<string, keyof PieceDraft> = {
    name: 'name', item: 'name', category: 'category', gross: 'grossGrams', 'gross wt': 'grossGrams', weight: 'grossGrams',
    stone: 'stoneGrams', 'stone wt': 'stoneGrams', huid: 'huid', cost: 'costRupees', pieces: 'quantity', qty: 'quantity',
    purity: 'purityPpt', making: 'makingRupees',
  };
  const header = split(lines[0]).map((h) => known[h.toLowerCase().replace(/\s*\(.*\)$/, '')]);
  const hasHeader = header.includes('grossGrams');
  const columns: (keyof PieceDraft | undefined)[] = hasHeader ? header : ['name', 'grossGrams', 'stoneGrams', 'huid', 'costRupees'];
  return lines.slice(hasHeader ? 1 : 0).map((line) => {
    const row: Record<string, string> = {};
    split(line).forEach((value, i) => {
      const key = columns[i];
      if (key && value) row[key] = value.replace(/,(?=\d{2,3}(\D|$))/g, '');
    });
    return row as Partial<PieceDraft>;
  });
}
