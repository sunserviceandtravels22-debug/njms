import { db } from '@/server/db';
import { Prisma } from '@prisma/client';

export type ComplianceActionResult = 'PASS' | 'COLLECT_PAN' | 'BLOCK' | 'FLAG_HIGH_VALUE';

export interface ComplianceCheckInput {
  entityType: 'Sale' | 'OldGoldVoucher' | 'GirviLoan' | 'Payment';
  entityId?: string;
  customerId?: string;
  customerName?: string;
  panOrAadhaar?: string;
  totalInvoicePaise: bigint;
  cashPaise: bigint;
  isInterState?: boolean;
  userId: string;
}

export interface ComplianceCheckOutput {
  allowed: boolean;
  action: ComplianceActionResult;
  ruleCode?: string;
  message?: string;
  eWayBillRequired?: boolean;
  reportable?: boolean;
}

export const ComplianceEngine = {
  /**
   * Rule 114B & Section 269ST live pre-transaction gate.
   * Must be called before committing any retail sale or cash payment.
   */
  async checkTransaction(
    input: ComplianceCheckInput,
    tx?: Prisma.TransactionClient
  ): Promise<ComplianceCheckOutput> {
    const client = (tx ?? db) as any;
    const { totalInvoicePaise, cashPaise, panOrAadhaar, customerId, userId, entityType, entityId, isInterState } = input;

    // Threshold constants (in paise)
    const HIGH_VALUE_PMLA_PAISE = 100_000_000n; // ₹10,00,000 (optional PMLA flag only, never blocks)
    const EWAY_BILL_THRESHOLD_PAISE = 5_000_000n; // ₹50,000

    const cleanPan = (panOrAadhaar || '').trim();

    // Cash / Bank / UPI / PAN blocking caps removed per shop owner rules:
    // accept any Cash, UPI, Card, or Bank tender amount cleanly without blocking save.

    // Interstate e-Way Bill notice (advisory only)
    const eWayBillRequired = Boolean(isInterState && totalInvoicePaise >= EWAY_BILL_THRESHOLD_PAISE);

    // Optional High Value Flagging (non-blocking audit metadata)
    let isReportable = false;
    if (totalInvoicePaise >= HIGH_VALUE_PMLA_PAISE) {
      isReportable = true;
      if (client.reportableTxn && entityId) {
        await client.reportableTxn.create({
          data: {
            customerId: customerId || null,
            entityType,
            entityId,
            reportType: 'HIGH_VALUE',
            amountPaise: totalInvoicePaise,
            reportedToFIU: false,
          },
        }).catch(() => null);
      }
    }

    // Record compliance check audit log if table exists
    if (client.complianceCheckLog && entityId) {
      await client.complianceCheckLog.create({
        data: {
          ruleId: 'UNRESTRICTED_TENDER',
          entityType,
          entityId,
          customerId: customerId || null,
          amountPaise: totalInvoicePaise,
          result: 'PASS',
          panCollected: cleanPan || null,
          checkedByUserId: userId,
        },
      }).catch(() => null);
    }

    return {
      allowed: true,
      action: isReportable ? 'FLAG_HIGH_VALUE' : 'PASS',
      eWayBillRequired,
      reportable: isReportable,
      message: eWayBillRequired
        ? 'Transaction approved. Note: Interstate supply exceeding ₹50,000 requires GST e-Way Bill.'
        : undefined,
    };
  },

  /**
   * List un-reported PMLA high-value transactions for FIU-IND returns.
   */
  async getPendingReportables() {
    return await (db as any).reportableTxn?.findMany({
      where: { reportedToFIU: false },
      orderBy: { createdAt: 'desc' },
      take: 100,
    }).catch(() => []);
  },
};
