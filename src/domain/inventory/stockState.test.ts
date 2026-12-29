// Implements: FR-INV-05
import { describe, expect, it } from 'vitest';
import { onHand, takeFromLot } from './stockState';

const lot = { name: 'Rings', quantity: 10, grossWeightMg: 100_000, netWeightMg: 100_000 };

describe('onHand', () => {
  const item = { quantity: 2, grossWeightMg: 5000, netWeightMg: 4000, purityPpt: 916 };
  it('counts pieces that are on approval or with a karigar', () => {
    expect(onHand({ ...item, status: 'ON_APPROVAL' })).toEqual({ pieces: 2, grossMg: 5000, netMg: 4000, fineMg: 3664 });
  });
  it('counts nothing once sold or lost', () => {
    expect(onHand({ ...item, status: 'SOLD' }).netMg).toBe(0);
    expect(onHand({ ...item, status: 'LOST' }).pieces).toBe(0);
  });
});

describe('takeFromLot', () => {
  it('sells 5 g and one ring from 100 g of 10 rings (sales document test)', () => {
    expect(takeFromLot(lot, { pieces: 1, grossMg: 5000, netMg: 5000 })).toEqual({
      quantity: 9,
      grossWeightMg: 95_000,
      netWeightMg: 95_000,
      emptied: false,
    });
  });
  it('blocks selling more grams or pieces than in stock', () => {
    expect(() => takeFromLot(lot, { pieces: 1, grossMg: 200_000, netMg: 200_000 })).toThrow('only 100.000 g');
    expect(() => takeFromLot(lot, { pieces: 11, grossMg: 1000, netMg: 1000 })).toThrow('only 10 pcs');
  });
  it('blocks grams left with no pieces, and pieces left with no grams', () => {
    expect(() => takeFromLot(lot, { pieces: 10, grossMg: 90_000, netMg: 90_000 })).toThrow('no pieces');
    expect(() => takeFromLot(lot, { pieces: 1, grossMg: 100_000, netMg: 100_000 })).toThrow('no weight');
  });
  it('allows a small weighing difference when the lot is emptied', () => {
    expect(takeFromLot(lot, { pieces: 10, grossMg: 99_990, netMg: 99_990 }).emptied).toBe(true);
  });
});
