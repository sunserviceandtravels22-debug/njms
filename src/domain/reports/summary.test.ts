// Implements: FR-REP-01
import { describe, expect, it } from 'vitest';
import { ageBucket, groupRows, toCsv, totalsOf, type Column } from './summary';

const columns: Column[] = [
  { key: 'name', label: 'Name', type: 'text' },
  { key: 'amount', label: 'Amount', type: 'money', total: true },
];

describe('report helpers', () => {
  const rows = [{ name: 'Ring', amount: 10.5 }, { name: 'Ring', amount: 2 }, { name: '=HACK()', amount: 1 }];
  it('totals and groups', () => {
    expect(totalsOf(columns, rows)).toEqual({ amount: 13.5 });
    expect(groupRows(rows, 'name', ['amount'])[0]).toEqual({ name: 'Ring', count: 2, amount: 12.5 });
  });
  it('writes CSV that a spreadsheet cannot run as a formula', () => {
    expect(toCsv(columns, rows)).toContain(`"'=HACK()","1"`);
  });
  it('buckets ages', () => {
    expect([ageBucket(10), ageBucket(45), ageBucket(200)]).toEqual(['0-30 days', '31-60 days', 'Over 90 days']);
  });
});
