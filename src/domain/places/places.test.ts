// Implements: FR-INV-08 | Doc: docs/plans/2026-12-30-part10d-stock-places.md §4, §10
import { describe, expect, it } from 'vitest';
import { address, canGoInside, codeFor, purposeAllows, shouldWeigh, treeOf, within } from './places';

const p = (id: string, parentId: string | null, kind = 'OTHER', emptyWeightMg = 0, purpose = 'BOTH') => ({ id, name: id, parentId, kind, emptyWeightMg, purpose });
const tree = treeOf([p('vault', null, 'TIJORI'), p('daraj', 'vault', 'DARAJ'), p('dabba', 'daraj', 'DABBA', 80_000, 'STOCK'), p('pudiya', 'dabba', 'PUDIYA', 1000)]);

describe('places', () => {
  it('gives the address from the outside in', () => {
    expect(address(tree, 'pudiya')).toBe('vault › daraj › dabba › pudiya');
    expect(within(tree, 'daraj').sort()).toEqual(['dabba', 'daraj', 'pudiya']);
  });

  it('refuses a dabba inside its own pudiya', () => {
    expect(canGoInside(tree, 'dabba', 'pudiya')).toBe(false);
    expect(canGoInside(tree, 'dabba', 'dabba')).toBe(false);
    expect(canGoInside(tree, 'pudiya', 'daraj')).toBe(true);
  });

  it('keeps girvi out of a stock dabba, at any depth', () => {
    expect(purposeAllows(tree, 'pudiya', 'GIRVI')).toBe(false);
    expect(purposeAllows(tree, 'daraj', 'GIRVI')).toBe(true);
  });

  it('adds the empty boxes to the pieces for the closed weight', () => {
    const pieces = [{ placeId: 'pudiya', grossWeightMg: 5000 }, { placeId: 'dabba', grossWeightMg: 10_000 }, { placeId: 'vault', grossWeightMg: 999 }];
    expect(shouldWeigh(tree, 'dabba', pieces)).toBe(80_000 + 1000 + 15_000);
  });

  it('numbers drawers inside their vault and dabbas across the shop', () => {
    expect(codeFor('DARAJ', 2, 'TJ1')).toBe('TJ1-D2');
    expect(codeFor('DABBA', 14, 'TJ1-D2')).toBe('D-014');
  });
});
