// Implements: FR-PLT-03, FR-INV-05 | Doc: 03_TECH §10
// Reads the source so a new route cannot quietly skip the role check or the stock ledger.
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? files(full) : [full];
  });

const src = path.join(__dirname, '..');
const OPEN = ['auth/login', 'auth/logout', 'auth/pin/verify'];

describe('every saving route', () => {
  it('goes through the guard', () => {
    const unguarded = files(path.join(src, 'app', 'api', 'v1'))
      .filter((f) => f.endsWith('route.ts'))
      .filter((f) => !OPEN.some((o) => f.replace(/\\/g, '/').endsWith(`${o}/route.ts`)))
      .filter((f) => /export (async function|const) (POST|PUT|PATCH|DELETE)\b/.test(readFileSync(f, 'utf8')))
      .filter((f) => {
        const code = readFileSync(f, 'utf8');
        const methods = code.match(/^export (async function|const) (POST|PUT|PATCH|DELETE)\b.*$/gm) ?? [];
        return methods.some((line) => !line.includes('guard('));
      });
    expect(unguarded).toEqual([]);
  });
});

describe('every change to stock', () => {
  it('writes to the stock movement ledger', () => {
    // These change prices, status or where a piece is kept, never what is in stock
    const exempt = ['services/places.ts', 'bhao-katna/route.ts', 'jangad/route.ts', 'reconcile/route.ts', 'postingRules.ts', 'stockLedger.ts'];
    const missing = [path.join(src, 'app', 'api'), path.join(src, 'server')]
      .flatMap(files)
      .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
      .filter((f) => !exempt.some((e) => f.replace(/\\/g, '/').endsWith(e)))
      .filter((f) => {
        const code = readFileSync(f, 'utf8');
        return /inventoryItem\.(create|update|updateMany|delete|deleteMany|upsert)\(/.test(code) && !code.includes('syncStock(');
      });
    expect(missing).toEqual([]);
  });
});
