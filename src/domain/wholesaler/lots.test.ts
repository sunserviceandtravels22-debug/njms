// Implements: FR-PUR-04 | Doc: docs/plans/2026-12-29-part1b-wholesaler-scenarios-and-wiring.md §6
import { describe, expect, it } from 'vitest';
import { consume, owedFineMg, settle, uncoveredSoldMg, valueAt, type OpenLot } from './lots';

const rs = (n: number) => BigInt(n) * 100n;
const lot = (id: string, openMg: number, openPaise: bigint): OpenLot => ({ id, billLineId: null, openMg, openPaise });

describe('wholesaler metal lots', () => {
  it('owes net weight times his touch', () => {
    expect(owedFineMg(100_000, 920)).toBe(92_000);
    expect(valueAt(92_000, rs(10_000))).toBe(rs(920_000));
  });

  it('a part cut shows the difference as a loss or gain', () => {
    const cut = settle([lot('a', 92_000, rs(920_000))], 40_000, valueAt(40_000, rs(10_200)));
    expect(cut.valuePaise).toBe(rs(400_000));
    expect(cut.lossPaise).toBe(rs(8_000));
    expect(cut.leftMg).toBe(0);
  });

  it('the last take leaves nothing behind, however the weights divide', () => {
    let open = lot('a', 10_000, 100_001n);
    let taken = 0n;
    for (const mg of [3_333, 3_333, 3_334]) {
      const use = consume([open], mg);
      taken += use.valuePaise;
      open = lot('a', open.openMg - mg, open.openPaise - use.valuePaise);
    }
    expect([open.openMg, open.openPaise, taken]).toEqual([0, 0n, 100_001n]);
  });

  it('more than is owed becomes an advance at the same rate', () => {
    const cut = settle([lot('a', 1_000, rs(10_000))], 1_500, valueAt(1_500, rs(11_000)));
    expect(cut.leftMg).toBe(500);
    expect(cut.advancePaise).toBe(rs(5_500));
    expect(cut.lossPaise).toBe(rs(1_000));
  });

  it('counts sold goods as not covered until grams are cut or paid', () => {
    const line = { owedMg: 9_200, receivedNetMg: 10_000, onHandNetMg: 0, openMg: 9_200 };
    expect(uncoveredSoldMg(line)).toBe(9_200);
    expect(uncoveredSoldMg({ ...line, openMg: 5_000 })).toBe(5_000);
    expect(uncoveredSoldMg({ ...line, openMg: 0 })).toBe(0);
    expect(uncoveredSoldMg({ ...line, onHandNetMg: 10_000 })).toBe(0);
  });
});
