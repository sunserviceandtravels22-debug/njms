// Implements: FR-INV-02, FR-INV-14
import { describe, expect, it } from 'vitest';
import { checkPiece, parsePasted, repeatedHuids, type PieceDraft } from './intake';
import { assignToTrays, expectedMg, judge, likelyMissing, type TrayDef } from './tray';

const good: PieceDraft = { name: 'Ring', category: 'Ring', metal: 'GOLD', purityPpt: 916, grossGrams: '6.450' };
const error = (over: Partial<PieceDraft>) => {
  const r = checkPiece({ ...good, ...over });
  return 'error' in r ? r.error : '';
};

describe('a piece going into stock', () => {
  it('works out net weight and leaves an empty cost as not known', () => {
    const r = checkPiece({ ...good, stoneGrams: '0.450', costRupees: '' });
    expect('piece' in r && [r.piece.netMg, r.piece.costPaise, r.piece.quantity]).toEqual([6000, null, 1]);
  });
  it('refuses weights and marks that cannot be right', () => {
    expect(error({ grossGrams: '' })).toContain('gross weight');
    expect(error({ stoneGrams: '7' })).toContain('Stones');
    expect(error({ purityPpt: 1200 })).toContain('Purity');
    expect(error({ grossGrams: '6450000' })).toContain('too large');
    expect(error({ huid: 'ABC12' })).toContain('6 letters');
    expect(error({ huid: 'ABC123', quantity: 3 })).toContain('one piece');
    expect(repeatedHuids([{ huid: 'abc123' }, { huid: '' }, { huid: 'ABC123' }])).toEqual([2]);
  });
  it('reads rows pasted from a spreadsheet, names with commas and grouped figures included', () => {
    const rows = parsePasted('Name\tGross Wt\tCost\nRing, plain\t6.450\t45,000');
    expect(rows).toEqual([{ name: 'Ring, plain', grossGrams: '6.450', costRupees: '45000' }]);
    expect(parsePasted('"Ring, plain",6.450')).toEqual([{ name: 'Ring, plain', grossGrams: '6.450' }]);
  });
});

const tray: TrayDef = { id: 't', metal: 'GOLD', categories: ['Ring'], purityPpt: null, tareMg: 100_000 };
const item = (id: string, grossWeightMg: number, category = 'Ring') => ({ id, metal: 'GOLD', category, purityPpt: 916, grossWeightMg });

describe('a tray', () => {
  const items = [item('a', 5000), item('b', 8000), item('c', 3000, 'Chain')];
  const { inTray, loose } = assignToTrays([tray], items);

  it('holds the pieces of its categories and should weigh them plus itself', () => {
    expect(loose.map((i) => i.id)).toEqual(['c']);
    expect(expectedMg(tray, inTray.get('t')!)).toBe(113_000);
  });
  it('names the likely missing piece when short', () => {
    expect(judge(108_000, 113_000, 20)).toEqual({ differenceMg: -5000, verdict: 'SHORT' });
    expect(likelyMissing(inTray.get('t')!, -5000, 20).map((i) => i.id)).toEqual(['a']);
  });
  it('accepts a small difference and questions a wild one', () => {
    expect(judge(113_015, 113_000, 20).verdict).toBe('MATCHES');
    expect(judge(113, 113_000, 20).verdict).toBe('CHECK_UNIT');
  });
});
