// Implements: FR-PUR-04, FR-PUR-09 | Doc: docs/plans/2026-12-29-part1b-wholesaler-scenarios-and-wiring.md §4
// Metal owed to a wholesaler is held in lots. A lot carries the value it was booked at, and
// taking grams out of it takes the same share of that value, the last take getting the rest,
// so nothing is lost to rounding. Weights are milligrams, money is paise.

export interface OpenLot {
  id: string;
  billLineId: string | null;
  openMg: number;
  openPaise: bigint;
}

export interface LotUse {
  lotId: string;
  fineMg: number;
  valuePaise: bigint;
}

const half = (n: bigint, d: bigint) => (n * 2n + d) / (d * 2n);

/** Money value of a weight at a rate per gram, rounded half up once. */
export const valueAt = (fineMg: number, ratePaisePerGram: bigint) => half(BigInt(fineMg) * ratePaisePerGram, 1000n);

/** Fine grams owed for goods: net weight × the wholesaler's touch (parts per thousand). */
export const owedFineMg = (netMg: number, touchPpt: number) => Number(half(BigInt(netMg) * BigInt(touchPpt), 1000n));

/**
 * Take grams from the lots in the order given. What the lots cannot cover is returned as
 * `leftMg`, which becomes an advance.
 */
export function consume(lots: OpenLot[], fineMg: number) {
  const uses: LotUse[] = [];
  let left = fineMg;
  let valuePaise = 0n;
  for (const lot of lots) {
    if (left <= 0) break;
    if (lot.openMg <= 0) continue;
    const take = Math.min(left, lot.openMg);
    const value = take === lot.openMg ? lot.openPaise : half(lot.openPaise * BigInt(take), BigInt(lot.openMg));
    uses.push({ lotId: lot.id, fineMg: take, valuePaise: value });
    left -= take;
    valuePaise += value;
  }
  return { uses, valuePaise, matchedMg: fineMg - left, leftMg: left };
}

/**
 * Grams leave the account for something worth `totalPaise` (the cut value, or the cost of
 * the metal given). `lossPaise` is the difference against what those grams were booked at:
 * positive is a loss, negative a gain.
 */
export function settle(lots: OpenLot[], fineMg: number, totalPaise: bigint) {
  const owed = consume(lots, fineMg);
  const settledPaise = owed.leftMg ? half(totalPaise * BigInt(owed.matchedMg), BigInt(fineMg)) : totalPaise;
  const advancePaise = totalPaise - settledPaise;
  return { ...owed, advancePaise, lossPaise: settledPaise - owed.valuePaise };
}

/** Sold but not yet covered, for one bill line: cuts and payments count against sold goods first. */
export function uncoveredSoldMg(line: { owedMg: number; receivedNetMg: number; onHandNetMg: number; openMg: number }) {
  if (line.receivedNetMg <= 0) return 0;
  const soldNet = Math.max(0, line.receivedNetMg - line.onHandNetMg);
  const soldOwed = Math.round((line.owedMg * soldNet) / line.receivedNetMg);
  const covered = line.owedMg - line.openMg;
  return Math.max(0, Math.min(line.openMg, soldOwed - covered));
}
