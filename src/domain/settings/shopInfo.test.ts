// Implements: FR-SET-02
import { describe, expect, it } from 'vitest';
import { shopInfoFrom, stateCodeOf } from './shopInfo';

describe('shopInfoFrom', () => {
  it('prints nothing the owner has not typed', () => {
    const info = shopInfoFrom({});
    expect([info.address, info.phone, info.gstin, info.terms]).toEqual(['', '', '', '']);
  });
  it('takes the saved details', () => {
    expect(shopInfoFrom({ 'shop.gstin': ' 27ABCDE1234F1Z5 ' }).gstin).toBe('27ABCDE1234F1Z5');
    expect(stateCodeOf('27ABCDE1234F1Z5')).toBe('27');
  });
});
