// Implements: FR-POS-04 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §27, §30
/** Split a price that already includes GST. The parts always add back to the price. */
export function splitInclusiveGst(totalPaise: bigint, rateBp: number) {
  const rate = BigInt(Math.max(0, Math.round(rateBp)));
  const half = (10000n + rate) / 2n;
  const taxablePaise = (totalPaise * 10000n + half) / (10000n + rate);
  const gstPaise = totalPaise - taxablePaise;
  const cgstPaise = gstPaise / 2n;
  return { taxablePaise, gstPaise, cgstPaise, sgstPaise: gstPaise - cgstPaise };
}
