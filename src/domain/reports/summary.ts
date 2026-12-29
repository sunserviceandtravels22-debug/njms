// Implements: FR-REP-01 | Screen: S-80 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §10
export type ColumnType = 'text' | 'date' | 'money' | 'grams' | 'number' | 'percent';
export interface Column {
  key: string;
  label: string;
  type: ColumnType;
  total?: boolean;
}
export type Row = Record<string, string | number | null> & { href?: string };

export function totalsOf(columns: Column[], rows: Row[]) {
  const totals: Record<string, number> = {};
  for (const c of columns) {
    if (c.total) totals[c.key] = Math.round(rows.reduce((n, r) => n + (Number(r[c.key]) || 0), 0) * 1000) / 1000;
  }
  return totals;
}

/** Add up rows that share a key, for "by category" style reports. */
export function groupRows(rows: Row[], by: string, sum: string[]): Row[] {
  const groups = new Map<string, Row>();
  for (const row of rows) {
    const name = String(row[by] ?? '—');
    const group = groups.get(name) ?? { [by]: name, count: 0, ...Object.fromEntries(sum.map((k) => [k, 0])) };
    group.count = Number(group.count) + 1;
    for (const k of sum) group[k] = Math.round((Number(group[k]) + (Number(row[k]) || 0)) * 1000) / 1000;
    groups.set(name, group);
  }
  return [...groups.values()];
}

export function ageBucket(days: number) {
  if (days <= 30) return '0-30 days';
  if (days <= 60) return '31-60 days';
  if (days <= 90) return '61-90 days';
  return 'Over 90 days';
}

/** Spreadsheet-safe CSV: quoted, and text that looks like a formula is defused. */
export function toCsv(columns: Column[], rows: Row[]) {
  const cell = (v: unknown) => {
    let s = v === null || v === undefined ? '' : String(v);
    if (typeof v === 'string' && /^[=+\-@]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  return [columns.map((c) => cell(c.label)).join(','), ...rows.map((r) => columns.map((c) => cell(r[c.key])).join(','))].join('\r\n');
}
