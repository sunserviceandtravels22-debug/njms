// Implements: FR-SET-02
import { describe, expect, it } from 'vitest';
import { shopInfoFrom, stateCodeOf } from './shopInfo';

describe('shopInfoFrom', () => {
  it('prints nothing the owner has not typed', () => {
    const info = shopInfoFrom({});
    expect([info.address, info.phone, info.gstin, info.terms]).toEqual(['', '', '', '']);
  });
  it('never prints the sample details the old screen saved', () => {
    const info = shopInfoFrom({ 'shop.address': 'Main Bazaar, Jewellery Market', 'shop.gstin': '07AAAAA0000A1Z5' });
    expect([info.address, info.gstin]).toEqual(['', '']);
  });
  it('takes the saved details', () => {
    expect(shopInfoFrom({ 'shop.gstin': ' 27ABCDE1234F1Z5 ' }).gstin).toBe('27ABCDE1234F1Z5');
    expect(stateCodeOf('27ABCDE1234F1Z5')).toBe('27');
  });
});
