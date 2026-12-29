// Implements: NFR-09 | Doc: docs/plans/2026-12-29-part3-bills-receipts-khata-calculations.md §5
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { addDays, financialYearStart, monthStart, monthStartBefore, todayInIndia } from './dates';

describe('India dates', () => {
  it('is already the next day after midnight in India', () => {
    expect(todayInIndia(new Date('2026-12-31T19:00:00Z'))).toBe('2027-01-01');
    expect(todayInIndia(new Date('2026-12-31T18:00:00Z'))).toBe('2026-12-31');
  });

  it('starts the financial year on 1 April of the right year', () => {
    expect(financialYearStart('2027-01-15')).toBe('2026-04-01');
    expect(financialYearStart('2027-03-31')).toBe('2026-04-01');
    expect(financialYearStart('2027-04-01')).toBe('2027-04-01');
  });

  it('moves across months and years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(monthStart('2026-12-29')).toBe('2026-12-01');
    expect(monthStartBefore('2027-02-10', 3)).toBe('2026-11-01');
  });
});

// Taking "today" from toISOString() gives yesterday's date before 5:30 am
describe('no code takes today from UTC', () => {
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) return files(full);
      return /\.tsx?$/.test(name) && !/\.test\./.test(name) ? [full] : [];
    });

  it('uses todayInIndia()', () => {
    const banned = /new Date\(\)\.toISOString\(\)\.(slice\(0, *10\)|split\('T'\))/;
    const found = files(path.resolve(__dirname, '..')).filter((f) => banned.test(readFileSync(f, 'utf8')));
    expect(found).toEqual([]);
  });
});
