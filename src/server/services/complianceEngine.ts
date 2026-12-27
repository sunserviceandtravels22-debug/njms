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
    const PAN_THRESHOLD_PAISE = 20_000_000n; // ₹2,00,000
    const CASH_LIMIT_269ST_PAISE = 20_000_000n; // ₹2,00,000
    const HIGH_VALUE_PMLA_PAISE = 100_000_000n; // ₹10,00,000
    const EWAY_BILL_THRESHOLD_PAISE = 5_000_000n; // ₹50,000

    const cleanPan = (panOrAadhaar || '').trim();

    // 1. Strict Section 269ST check on single cash tender
    if (cashPaise >= CASH_LIMIT_269ST_PAISE) {
      return {
        allowed: false,
        action: 'BLOCK',
        ruleCode: 'SEC_269ST_BREACH',
        message:
          'Section 269ST of Income Tax Act strictly prohibits receiving ₹2,00,000 or more in cash for a single transaction. Please tender the balance via UPI, Card, or Bank Transfer.',
      };
    }

    // 2. Cumulative Section 269ST check (aggregate cash received today from this customer)
    if (customerId && cashPaise > 0n) {
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);

      const todayCashPayments = await client.payment.findMany({
        where: {
          direction: 'IN',
          mode: 'CASH',
          businessDate: { gte: todayStart },
          sale: { customerId },
        },
        select: { amountPaise: true },
      }).catch(() => []);

      const priorCashPaise = todayCashPayments.reduce(
        (acc: bigint, p: { amountPaise: bigint }) => acc + BigInt(p.amountPaise),
        0n
      );

      if (priorCashPaise + cashPaise >= CASH_LIMIT_269ST_PAISE) {
        return {
          allowed: false,
          action: 'BLOCK',
          ruleCode: 'SEC_269ST_CUMULATIVE_BREACH',
          message: `Aggregate cash received from this customer today is ₹${Number(priorCashPaise) / 100}. Adding ₹${Number(cashPaise) / 100} breaches Section 269ST limit (₹2,00,000). Payment must be made digitally.`,
        };
      }
    }

    // 3. Rule 114B: PAN required for sale >= ₹2,00,000
    if (totalInvoicePaise >= PAN_THRESHOLD_PAISE && !cleanPan) {
      return {
        allowed: false,
        action: 'COLLECT_PAN',
        ruleCode: 'RULE_114B_PAN_REQUIRED',
        message:
          'Income Tax Rule 114B requires Customer PAN or Form 60 for any jewelry purchase transaction of ₹2,00,000 or more.',
      };
    }

    // 4. Interstate e-Way Bill check
    const eWayBillRequired = Boolean(isInterState && totalInvoicePaise >= EWAY_BILL_THRESHOLD_PAISE);

    // 5. PMLA High Value Transaction Flagging (>= ₹10 Lakhs)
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
          ruleId: 'DEFAULT_STATUTORY_GATE',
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
