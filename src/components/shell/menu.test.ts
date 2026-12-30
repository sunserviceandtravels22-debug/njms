// Implements: FR-PLT-01
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MAIN_MENU, menuFor, placeOf } from './menu';

const PAGES = path.resolve(__dirname, '../../app/(app)');
const pages = (dir: string, route = ''): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? pages(path.join(dir, e.name), `${route}/${e.name}`) : e.name === 'page.tsx' ? [route] : [],
  );

/** Reached from another page, or only a redirect. */
const NOT_IN_MENU = new Set(['/pos', '/pos/history', '/settlement-queue', '/inventory/dashboard', '/search', '/credit/interest-check', '/settings/templates', '/places/labels', '/girvi/buy-back']);

describe('menu', () => {
  const listed = MAIN_MENU.flatMap((m) => [m.href, ...(m.subItems ?? []).map((s) => s.href)]);

  it('has an entry for every page', () => {
    const missing = pages(PAGES).filter((p) => !p.includes('[') && !NOT_IN_MENU.has(p) && !listed.includes(p));
    expect(missing).toEqual([]);
  });

  it('points only at pages that exist', () => {
    const all = new Set(pages(PAGES));
    expect(listed.filter((href) => !all.has(href))).toEqual([]);
  });

  it('knows which group a page belongs to', () => {
    const owner = menuFor('OWNER');
    expect(placeOf(owner, '/credit')?.group.id).toBe('sales-udhari');
    expect(placeOf(owner, '/sales/pos')?.href).toBe('/sales/pos');
    expect(placeOf(owner, '/wholesalers/abc')?.href).toBe('/wholesalers');
    expect(placeOf(owner, '/orders/custom')?.group.id).toBe('orders');
  });

  it('hides what a login may not use', () => {
    const staff = menuFor('STAFF').flatMap((g) => [g.href, ...g.subItems.map((s) => s.href)]);
    expect(staff).not.toContain('/audit-log');
    expect(staff).not.toContain('/reports');
    expect(staff).toContain('/credit');
    expect(staff).toContain('/daily-close');
  });
});
