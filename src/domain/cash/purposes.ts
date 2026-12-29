// Implements: FR-CSH-01 | Screen: S-50 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §9
// What a hand-entered cash or bank line is for. The purpose decides the accounts entry,
// and so whether it counts in profit.

export type Effect = 'income' | 'expense' | 'none';
export type Role = 'OWNER' | 'MANAGER' | 'STAFF' | 'ACCOUNTANT';

export interface Purpose {
  key: string;
  label: string;
  direction: 'IN' | 'OUT';
  account: string; // the other side of the entry
  flowKind: string;
  profit: Effect;
  roles?: Role[];
  needsParty?: boolean;
  hasCategory?: boolean;
}

const BOSS: Role[] = ['OWNER', 'MANAGER'];

export const PURPOSES: Purpose[] = [
  { key: 'EXPENSE', label: 'Shop expense', direction: 'OUT', account: '4006', flowKind: 'EXPENSE', profit: 'expense', hasCategory: true },
  { key: 'KARIGAR', label: 'Karigar labour', direction: 'OUT', account: '4006', flowKind: 'KARIGAR_LABOUR', profit: 'expense', needsParty: true },
  { key: 'INTEREST', label: 'Interest paid', direction: 'OUT', account: '4004', flowKind: 'EXPENSE', profit: 'expense', needsParty: true },
  { key: 'OWNER_OUT', label: 'Owner took out', direction: 'OUT', account: '2501', flowKind: 'OWNER_DRAWING', profit: 'none', roles: BOSS },
  { key: 'LOAN_REPAY', label: 'Loan repaid', direction: 'OUT', account: '2005', flowKind: 'LOAN_REPAID', profit: 'none', needsParty: true, roles: BOSS },
  { key: 'ADVANCE_GIVEN', label: 'Advance given', direction: 'OUT', account: '1012', flowKind: 'EXPENSE', profit: 'none', needsParty: true },
  { key: 'HELD_OUT', label: "Returned other's money", direction: 'OUT', account: '2009', flowKind: 'REFUND', profit: 'none', needsParty: true },
  { key: 'CORRECTION_OUT', label: 'Correction (short)', direction: 'OUT', account: '4007', flowKind: 'CASH_ADJUSTMENT', profit: 'expense', roles: ['OWNER'] },

  { key: 'OTHER_INCOME', label: 'Other income', direction: 'IN', account: '3005', flowKind: 'OTHER_INCOME', profit: 'income' },
  { key: 'OWNER_IN', label: 'Owner put in', direction: 'IN', account: '2501', flowKind: 'OWNER_CAPITAL', profit: 'none', roles: BOSS },
  { key: 'LOAN_IN', label: 'Loan taken', direction: 'IN', account: '2005', flowKind: 'LOAN_TAKEN', profit: 'none', needsParty: true, roles: BOSS },
  { key: 'ADVANCE_BACK', label: 'Advance returned', direction: 'IN', account: '1012', flowKind: 'OTHER_INCOME', profit: 'none', needsParty: true },
  { key: 'HELD_IN', label: "Holding other's money", direction: 'IN', account: '2009', flowKind: 'OTHER_INCOME', profit: 'none', needsParty: true },
  { key: 'CORRECTION_IN', label: 'Correction (extra)', direction: 'IN', account: '4007', flowKind: 'CASH_ADJUSTMENT', profit: 'none', roles: ['OWNER'] },
];

export const purposeByKey = (key: string) => PURPOSES.find((p) => p.key === key);

export const purposesFor = (direction: 'IN' | 'OUT', role: Role) =>
  PURPOSES.filter((p) => p.direction === direction && (!p.roles || p.roles.includes(role)));

/** For callers that only say which way the money went. */
export function purposeFrom(flowKind: string | undefined, direction: 'IN' | 'OUT') {
  return (
    PURPOSES.find((p) => p.direction === direction && p.flowKind === flowKind) ??
    purposeByKey(direction === 'IN' ? 'OTHER_INCOME' : 'EXPENSE')!
  );
}

export const EXPENSE_CATEGORIES = ['Rent', 'Salary', 'Tea and snacks', 'Electricity', 'Packing', 'Repairs', 'Travel', 'Other'];
