// Implements: FR-PLT-03 | Doc: 03_TECH §10

import { Role } from '@prisma/client';

export type Capability =
  | 'SALE_READ_WRITE'
  | 'SALE_REVERSE'
  | 'SALE_RETURN'
  | 'STOCK_WRITE'
  | 'STOCK_DELETE'
  | 'PURCHASE_WRITE'
  | 'REPLEDGE_MANAGE'
  | 'VENDOR_SETTLE'
  | 'CASH_ENTRY'
  | 'CASH_CANCEL'
  | 'MASTERS_WRITE'
  | 'ACCOUNTS_WRITE'
  | 'OWN_WORK'
  | 'CUSTOMER_READ_WRITE'
  | 'PAYMENT_TAKE'
  | 'GIRVI_CREATE'
  | 'GIRVI_RELEASE'
  | 'DISCOUNT_OVERRIDE'
  | 'LTV_OVERRIDE'
  | 'REVERSE_WRITE_OFF'
  | 'UDHARI_OWNER'
  | 'FINANCE_VIEW'
  | 'EDIT_RATES_SETTINGS'
  | 'RATE_SNAPSHOT_CREATE'
  | 'RATE_SNAPSHOT_CORRECT'
  | 'VIEW_ACTIVITY_LOG'
  | 'EXPORT_ACTIVITY_LOG'
  | 'BARCODE_PRINT'
  | 'BARCODE_TEMPLATE_EDIT'
  | 'REPORTS_PROFIT_COST'
  | 'EXPORT_BACKUP';

const PERMISSION_MATRIX: Record<Capability, Role[]> = {
  SALE_READ_WRITE: [Role.STAFF, Role.MANAGER, Role.OWNER],
  SALE_REVERSE: [Role.OWNER], // cancel a bill
  SALE_RETURN: [Role.MANAGER, Role.OWNER], // return or exchange at the counter
  STOCK_WRITE: [Role.MANAGER, Role.OWNER],
  STOCK_DELETE: [Role.OWNER],
  PURCHASE_WRITE: [Role.MANAGER, Role.OWNER], // purchase lots, memo-in, old metal refining
  REPLEDGE_MANAGE: [Role.MANAGER, Role.OWNER],
  VENDOR_SETTLE: [Role.OWNER],
  CASH_ENTRY: [Role.STAFF, Role.MANAGER, Role.OWNER],
  CASH_CANCEL: [Role.MANAGER, Role.OWNER],
  MASTERS_WRITE: [Role.MANAGER, Role.OWNER], // vendors, locations, categories, tags
  ACCOUNTS_WRITE: [Role.OWNER],
  OWN_WORK: [Role.STAFF, Role.MANAGER, Role.OWNER, Role.ACCOUNTANT], // own drafts, sign-out, calculators
  CUSTOMER_READ_WRITE: [Role.STAFF, Role.MANAGER, Role.OWNER],
  PAYMENT_TAKE: [Role.STAFF, Role.MANAGER, Role.OWNER],
  GIRVI_CREATE: [Role.STAFF, Role.MANAGER, Role.OWNER],
  GIRVI_RELEASE: [Role.MANAGER, Role.OWNER],
  DISCOUNT_OVERRIDE: [Role.MANAGER, Role.OWNER],
  LTV_OVERRIDE: [Role.MANAGER, Role.OWNER],
  REVERSE_WRITE_OFF: [Role.OWNER],
  UDHARI_OWNER: [Role.OWNER], // change an udhari's terms
  FINANCE_VIEW: [Role.MANAGER, Role.OWNER, Role.ACCOUNTANT], // reports and analytics
  EDIT_RATES_SETTINGS: [Role.OWNER],
  RATE_SNAPSHOT_CREATE: [Role.MANAGER, Role.OWNER],
  RATE_SNAPSHOT_CORRECT: [Role.OWNER],
  VIEW_ACTIVITY_LOG: [Role.MANAGER, Role.OWNER],
  EXPORT_ACTIVITY_LOG: [Role.OWNER, Role.ACCOUNTANT],
  BARCODE_PRINT: [Role.STAFF, Role.MANAGER, Role.OWNER],
  BARCODE_TEMPLATE_EDIT: [Role.MANAGER, Role.OWNER],
  REPORTS_PROFIT_COST: [Role.OWNER, Role.ACCOUNTANT],
  EXPORT_BACKUP: [Role.OWNER, Role.ACCOUNTANT],
};

export function hasCapability(role: Role, capability: Capability): boolean {
  const allowedRoles = PERMISSION_MATRIX[capability];
  return allowedRoles ? allowedRoles.includes(role) : false;
}

/** What things cost and what was earned on them. */
export const canSeeCost = (role: Role) => hasCapability(role, 'REPORTS_PROFIT_COST');

export function assertCapability(role: Role, capability: Capability): void {
  if (!hasCapability(role, capability)) {
    throw new Error(`Permission denied: Role ${role} cannot perform ${capability}`);
  }
}
