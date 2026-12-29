// Implements: FR-VGR-03 | Screen: S-55 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §8
/** Figures for one packet: customer loan C, vendor amount V, metal value today. Information only. */
export function packetFigures(input: {
  customerPaise: bigint;
  customerRatePct: number; // per month
  vendorPaise: bigint;
  vendorRatePct: number; // per month
  valuePaise: bigint;
}) {
  const c = Number(input.customerPaise);
  const v = Number(input.vendorPaise);
  const value = Number(input.valuePaise);
  const percent = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
  return {
    ratioPct: percent(v, c),
    customerLtvPct: percent(c, value),
    vendorLtvPct: percent(v, value),
    monthlySpreadPaise: BigInt(Math.round((c * input.customerRatePct - v * input.vendorRatePct) / 100)),
    extraOverLoanPaise: input.vendorPaise - input.customerPaise,
  };
}
