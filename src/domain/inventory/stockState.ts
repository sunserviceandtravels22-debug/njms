// Implements: FR-INV-05 | Doc: 03_TECH §6; docs/plans/2026-12-29-reconstruction-plan.md §4
// Pure rules for what counts as stock in hand.

/** Statuses where the piece is still the shop's to count (in the showcase, on approval, with a karigar…). */
export const ON_HAND_STATUSES = [
  'IN_STOCK',
  'ON_HOLD',
  'ON_TRAY',
  'RESERVED_ORDER',
  'ON_APPROVAL',
  'WITH_KARIGAR',
  'DAMAGED',
  'PLEDGED',
  'IN_REPAIR_STAGE',
];

/** A weighing difference this small is not treated as metal left behind. */
export const WEIGHT_TOLERANCE_MG = 20;

export interface StockFigure {
  pieces: number;
  grossMg: number;
  netMg: number;
  fineMg: number;
}

export const NO_STOCK: StockFigure = { pieces: 0, grossMg: 0, netMg: 0, fineMg: 0 };

export function onHand(item: {
  status: string;
  quantity: number;
  grossWeightMg: number;
  netWeightMg: number;
  purityPpt: number;
}): StockFigure {
  if (!ON_HAND_STATUSES.includes(item.status)) return NO_STOCK;
  return {
    pieces: Math.max(0, item.quantity),
    grossMg: item.grossWeightMg,
    netMg: item.netWeightMg,
    fineMg: Math.round((item.netWeightMg * item.purityPpt) / 1000),
  };
}

/** What a lot is left with after selling from it. Throws when the figures cannot both be true. */
export function takeFromLot(
  lot: { name: string; quantity: number; grossWeightMg: number; netWeightMg: number },
  sold: { pieces: number; grossMg: number; netMg: number },
): { quantity: number; grossWeightMg: number; netWeightMg: number; emptied: boolean } {
  const grams = (mg: number) => (mg / 1000).toFixed(3);
  const pieces = Math.max(1, lot.quantity);
  if (sold.pieces > pieces) {
    throw new Error(`Cannot sell ${sold.pieces} pcs of "${lot.name}" — only ${pieces} pcs in stock.`);
  }
  if (sold.netMg > lot.netWeightMg + WEIGHT_TOLERANCE_MG) {
    throw new Error(`Cannot sell ${grams(sold.netMg)} g of "${lot.name}" — only ${grams(lot.netWeightMg)} g in stock.`);
  }
  const quantity = pieces - sold.pieces;
  const netLeft = Math.max(0, lot.netWeightMg - sold.netMg);
  if (quantity === 0 && netLeft > WEIGHT_TOLERANCE_MG) {
    throw new Error(`"${lot.name}" would keep ${grams(netLeft)} g with no pieces. Correct the pieces or the weight.`);
  }
  if (quantity > 0 && netLeft <= 0) {
    throw new Error(`"${lot.name}" would keep ${quantity} pcs with no weight. Correct the pieces or the weight.`);
  }
  const emptied = quantity === 0;
  return {
    quantity,
    grossWeightMg: emptied ? 0 : Math.max(0, lot.grossWeightMg - sold.grossMg),
    netWeightMg: emptied ? 0 : netLeft,
    emptied,
  };
}
