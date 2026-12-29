// Implements: FR-VGR-01 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §8
/** Split an amount in proportion to the weights; the parts always add up to the total. */
export function splitPaise(total: bigint, weights: bigint[]): bigint[] {
  const sum = weights.reduce((n, w) => n + w, 0n);
  let used = 0n;
  return weights.map((w, i) => {
    const part = i === weights.length - 1 ? total - used : sum > 0n ? (total * w) / sum : total / BigInt(weights.length);
    used += part;
    return part;
  });
}
