// Implements: FR-SET-01
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { applySection, checkField, readField, sectionById, SECTIONS } from './registry';

const SRC = path.resolve(__dirname, '../..');
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(path.join(dir, e.name)) : /\.tsx?$/.test(e.name) && !e.name.includes('.test.') ? [path.join(dir, e.name)] : [],
  );
const field = (section: string, id: string) => sectionById(section)!.fields.find((f) => f.id === id)!;

describe('settings list', () => {
  it('holds no setting that nothing in the app obeys', () => {
    // Everything except the list itself and the files that only declare defaults
    const code = files(SRC)
      .filter((f) => !/settings[\\/](registry|shopRules|shopInfo|branding|messages)\.ts$/.test(f))
      .map((f) => readFileSync(f, 'utf8'))
      .join('\n');
    // Read through a helper under another name
    const alias: Record<string, string> = {
      'shop.rules.lotCategories': 'isLotCategory',
      'girvi.goldInterestBp': 'girviRatePct',
      'girvi.silverInterestBp': 'girviSilverRatePct',
    };
    const unused = SECTIONS.flatMap((s) => s.fields)
      .filter((f) => {
        // How the rest of the app would read it: a part of an object by its own name,
        // shop details through `shop.<name>`, anything else by its stored key
        const path = f.sub ? `${f.key}.${f.sub}` : f.key;
        const read = alias[path] ?? f.sub ?? (f.key.startsWith('shop.') ? `shop.${f.id}` : f.key);
        return !new RegExp(`${read.replace(/\./g, '\\.')}\\b`).test(code);
      })
      .map((f) => `${f.key}${f.sub ? `.${f.sub}` : ''}`);
    expect(unused).toEqual([]);
  });

  it('shows stored basis points as percent and saves them back', () => {
    const gold = field('girvi', 'goldInterestBp');
    expect(readField({ 'girvi.goldInterestBp': 200 }, gold)).toBe(2);
    expect(checkField(gold, '1.75')).toEqual({ stored: 175 });
    expect(readField({}, gold)).toBe(1.5);
  });

  it('refuses values that cannot be right', () => {
    expect(checkField(field('tax', 'jewelleryBp'), '900')).toEqual({ error: 'At most 28' });
    expect(checkField(field('udhari', 'udhariDueDays'), '-1')).toEqual({ error: 'At least 0' });
    expect(checkField(field('shop', 'gstin'), '12345')).toHaveProperty('error');
    expect(checkField(field('shop', 'gstin'), '27abcde1234f1z5')).toEqual({ stored: '27ABCDE1234F1Z5' });
    expect(checkField(field('shop', 'gstin'), '')).toEqual({ stored: '' });
    expect(checkField(field('shop', 'name'), '  ')).toHaveProperty('error');
  });

  it('keeps the other parts of a shared setting', () => {
    const { updates } = applySection({ 'shop.rules': { udhariDueDays: 15, vendorRatePct: 2 } }, sectionById('udhari')!, { udhariDueDays: '45' });
    expect(updates['shop.rules']).toEqual({ udhariDueDays: 45, vendorRatePct: 2 });
  });
});
