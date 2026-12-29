// Implements: FR-SET-01
import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, isLotCategory, shopRulesFrom } from './shopRules';

describe('shopRulesFrom', () => {
  it('uses the defaults when nothing is saved', () => {
    expect(shopRulesFrom({})).toEqual(DEFAULT_RULES);
  });
  it('reads rates saved in basis points and ignores rubbish', () => {
    const r = shopRulesFrom({ 'girvi.goldInterestBp': 200, 'shop.rules': { vendorSharePct: 'abc', lotCategories: ['Payal'] } });
    expect(r.girviRatePct).toBe(2);
    expect(r.vendorSharePct).toBe(75);
    expect(isLotCategory(r, 'payal ')).toBe(true);
  });
});
