// Implements: FR-INV-15 | Screen: S-223 | Doc: docs/plans/2026-12-29-part1-wholesaler-metal-billing-plan.md §8
// Net metal position: what we have, less what we must give. Positive gains when the rate
// rises. Metal held for others is never part of it.

export interface PositionParts {
  stockMg: number; // our goods in hand
  oldMetalMg: number; // old metal in the locker or at the refiner, not yet passed on
  karigarMg: number; // our metal out with karigars
  advanceMg: number; // paid or given to wholesalers ahead of goods
  owedMg: number; // rate-open grams owed to wholesalers
  customerDepositMg: number; // customers' metal we hold on account
  ordersMg: number; // ordered pieces whose price is already fixed
}

export function netPosition(p: PositionParts) {
  const haveMg = p.stockMg + p.oldMetalMg + p.karigarMg + p.advanceMg;
  const giveMg = p.owedMg + p.customerDepositMg + p.ordersMg;
  return { haveMg, giveMg, netMg: haveMg - giveMg };
}

/** Change in value when the rate moves by `rupees` per gram. */
export const effectOfMove = (netMg: number, rupees: number) => Math.round((netMg * rupees) / 1000);
