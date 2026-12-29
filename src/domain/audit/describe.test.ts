// Implements: FR-PLT-05 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §10
import { describe, expect, it } from 'vitest';
import { areaOf, changesOf, didWhat, isImportant, subjectOf } from './describe';

describe('activity log in plain words', () => {
  it('names the part of the shop, narrower words first', () => {
    expect(areaOf('DAY_CLOSED', 'BUSINESS_DAY')).toBe('Cash and day');
    expect(areaOf('GIRVI_HANDOVER_STATE', 'GirviLoan')).toBe('Girvi');
    expect(areaOf('CREATE', 'RepledgeLink')).toBe('Vendor girvi');
    expect(areaOf('LOGIN_FAILED', 'User')).toBe('Sign-ins');
    expect(areaOf('CREATE_INVENTORY_ITEM', 'InventoryItem')).toBe('Stock');
  });

  it('writes what was done and what was touched', () => {
    expect(didWhat('UDHARI_WRITTEN_OFF')).toBe('wrote off an udhari');
    expect(didWhat('SOMETHING_NEW_HERE')).toBe('something new here');
    expect(subjectOf({ creditNo: 'CR-7', amountRupees: 1500 }, null)).toBe('CR-7 · ₹1,500');
  });

  it('shows changes without ids, and hides cost from those who may not see it', () => {
    const before = { name: 'Ring', costPaise: 1, userId: 'x' };
    const after = { name: 'Chain', costPaise: 2, userId: 'y' };
    expect(changesOf(before, after, true).map((c) => c.label)).toEqual(['Name', 'Cost Paise']);
    expect(changesOf(before, after, false)).toEqual([{ label: 'Name', before: 'Ring', after: 'Chain' }]);
  });

  it('marks reversals and settings as important', () => {
    expect(isImportant('CASH_ENTRY_REVERSED', 'INFO')).toBe(true);
    expect(isImportant('UPDATE_SETTING', 'INFO')).toBe(true);
    expect(isImportant('LOGIN_SUCCESS', 'INFO')).toBe(false);
  });
});
