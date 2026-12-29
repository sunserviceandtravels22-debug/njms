import { db } from '@/server/db';
import { Prisma } from '@prisma/client';
import { assertPeriodOpen } from './periodLock';

export interface GlLineInput {
  accountCode: string;
  debitPaise: bigint;
  creditPaise: bigint;
}

export interface PostJournalInput {
  journalDate: Date;
  refType: string;
  refId: string;
  narration: string;
  createdById: string;
  lines: GlLineInput[];
  allowLockedPeriodOverride?: boolean;
}

// Control ledgers that cannot be posted to directly via manual vouchers (ACC-02)
export const CONTROL_LEDGER_CODES = new Set([
  '1003', // Gold Stock Inventory
  '1004', // Silver Stock Inventory
  '1005', // Sundry Debtors (Udhari)
  '1006', // Girvi Principal Receivable
  '1008', // Old Metal Stock
  '2001', // Sundry Creditors (Suppliers/Karigars)
  '2005', // Financier Loans Taken
]);

export const STANDARD_SARAFA_ACCOUNTS = [
  { code: '1001', name: 'Cash in Hand (Galla)', type: 'ASSET', normalBalance: 'DEBIT' },
  { code: '1002', name: 'Bank Accounts & UPI', type: 'ASSET', normalBalance: 'DEBIT' },
  { code: '1003', name: 'Gold Stock Inventory', type: 'ASSET', normalBalance: 'DEBIT' },
  { code: '1004', name: 'Silver Stock Inventory', type: 'ASSET', normalBalance: 'DEBIT' },
  { code: '1005', name: 'Sundry Debtors (Customer Udhar)', type: 'ASSET', normalBalance: 'DEBIT' },
  { code: '1006', name: 'Girvi Principal Receivable', type: 'ASSET', normalBalance: 'DEBIT' },
  { code: '1007', name: 'Girvi Interest Due', type: 'ASSET', normalBalance: 'DEBIT' },
  { code: '1008', name: 'Old Metal / Scrap Stock', type: 'ASSET', normalBalance: 'DEBIT' },
  { code: '1009', name: 'UPI / Card In Transit', type: 'ASSET', normalBalance: 'DEBIT' },
  { code: '1010', name: 'GST Input Tax Credit', type: 'ASSET', normalBalance: 'DEBIT' },
  { code: '1011', name: 'Metal With Refiner / Karigar', type: 'ASSET', normalBalance: 'DEBIT' },
  { code: '1012', name: 'Advances Given', type: 'ASSET', normalBalance: 'DEBIT' },
  { code: '2009', name: 'Money Held For Others', type: 'LIABILITY', normalBalance: 'CREDIT' },
  { code: '2001', name: 'Sundry Creditors (Wholesaler Karigar)', type: 'LIABILITY', normalBalance: 'CREDIT' },
  { code: '2002', name: 'Output CGST 1.5% Payable', type: 'LIABILITY', normalBalance: 'CREDIT' },
  { code: '2003', name: 'Output SGST 1.5% Payable', type: 'LIABILITY', normalBalance: 'CREDIT' },
  { code: '2004', name: 'Output IGST 3.0% Payable', type: 'LIABILITY', normalBalance: 'CREDIT' },
  { code: '2005', name: 'Vendor / Financier Loans Taken', type: 'LIABILITY', normalBalance: 'CREDIT' },
  { code: '2006', name: 'Vendor Interest Payable', type: 'LIABILITY', normalBalance: 'CREDIT' },
  { code: '2007', name: 'Customer Advances & Metal Credit', type: 'LIABILITY', normalBalance: 'CREDIT' },
  { code: '2008', name: 'Surplus Payable to Borrowers', type: 'LIABILITY', normalBalance: 'CREDIT' },
  { code: '2501', name: "Owner's Capital Account", type: 'EQUITY', normalBalance: 'CREDIT' },
  { code: '2101', name: 'Wholesaler Metal Payable (rate open)', type: 'LIABILITY', normalBalance: 'CREDIT' },
  { code: '4008', name: 'Metal Rate Loss', type: 'EXPENSE', normalBalance: 'DEBIT' },
  { code: '3001', name: 'Retail Jewelry Sales', type: 'INCOME', normalBalance: 'CREDIT' },
  { code: '3002', name: 'Making Charges Collected', type: 'INCOME', normalBalance: 'CREDIT' },
  { code: '3003', name: 'Girvi Interest Income', type: 'INCOME', normalBalance: 'CREDIT' },
  { code: '3004', name: 'Metal Rate / Weight Gain', type: 'INCOME', normalBalance: 'CREDIT' },
  { code: '2999', name: 'Unclassified Money (check and correct)', type: 'LIABILITY', normalBalance: 'CREDIT' },
  { code: '3005', name: 'Other Income', type: 'INCOME', normalBalance: 'CREDIT' },
  { code: '3006', name: 'Udhari Interest Income', type: 'INCOME', normalBalance: 'CREDIT' },
  { code: '4001', name: 'Old Gold / Scrap Purchases', type: 'EXPENSE', normalBalance: 'DEBIT' },
  { code: '4002', name: 'Discounts Allowed & Write-Offs', type: 'EXPENSE', normalBalance: 'DEBIT' },
  { code: '4003', name: 'Cost of Goods Sold (COGS)', type: 'EXPENSE', normalBalance: 'DEBIT' },
  { code: '4004', name: 'Vendor Interest Paid & Charges', type: 'EXPENSE', normalBalance: 'DEBIT' },
  { code: '4005', name: 'Refining / Melting Loss', type: 'EXPENSE', normalBalance: 'DEBIT' },
  { code: '4006', name: 'Shop Operating Expenses', type: 'EXPENSE', normalBalance: 'DEBIT' },
  { code: '4007', name: 'Cash Shortage / Rounding Diff', type: 'EXPENSE', normalBalance: 'DEBIT' },
] as const;

let coaReady = false;

export const GlPostingService = {
  /**
   * Seed/ensure all standard Sarafa Double-Entry Chart of Accounts exist in a single fast check.
   */
  async ensureChartOfAccounts(tx?: Prisma.TransactionClient) {
    if (coaReady) return;
    const client = (tx ?? db) as any;
    if (!client.glAccount) return;

    const existing = await client.glAccount.findMany({
      select: { code: true },
    });
    const existingCodes = new Set<string>(existing.map((a: any) => a.code));
    const missing = STANDARD_SARAFA_ACCOUNTS.filter((acc) => !existingCodes.has(acc.code));

    if (missing.length > 0) {
      await client.glAccount
        .createMany({
          data: missing.map((acc) => ({
            code: acc.code,
            name: acc.name,
            type: acc.type,
            normalBalance: acc.normalBalance,
            active: true,
          })),
          skipDuplicates: true,
        })
        .catch(() => null);
    }
    coaReady = true;
  },

  /**
   * Post double-entry journal with strict Debit = Credit invariant, Period Lock check,
   * and automatic sequential journalNo (JNL-YYYY-NNNN).
   */
  async postJournalEntry(tx: Prisma.TransactionClient, input: PostJournalInput) {
    const client = tx as any;
    if (!client.glJournal || !client.glAccount) return;

    await assertPeriodOpen(input.journalDate, {
      tx,
      allowOwnerOverride: input.allowLockedPeriodOverride,
    });

    await this.ensureChartOfAccounts(tx);

    let totalDebit = 0n;
    let totalCredit = 0n;

    for (const l of input.lines) {
      if (l.debitPaise < 0n || l.creditPaise < 0n) {
        throw new Error('GL_NEGATIVE_LINE: Debit and Credit values must be non-negative.');
      }
      totalDebit += BigInt(l.debitPaise);
      totalCredit += BigInt(l.creditPaise);
    }

    if (totalDebit === 0n || totalDebit !== totalCredit) {
      throw new Error(
        `GL_UNBALANCED_ENTRY: Total Debits (₹${Number(totalDebit) / 100}) must equal Total Credits (₹${Number(totalCredit) / 100})`
      );
    }

    const accountCodes = Array.from(new Set(input.lines.map((l) => l.accountCode)));
    const accounts = await client.glAccount.findMany({
      where: { code: { in: accountCodes } },
    });
    const accountMap = new Map<string, string>(accounts.map((a: any) => [a.code, a.id]));

    const year = new Date(input.journalDate).getFullYear();
    const counter = await client.counter.upsert({
      where: { key: `gl_journal_${year}` },
      update: { nextValue: { increment: 1 } },
      create: { key: `gl_journal_${year}`, nextValue: 2 },
    });
    const seq = counter.nextValue - 1;
    const journalNo = `JNL-${year}-${String(seq).padStart(4, '0')}`;

    const journal = await client.glJournal.create({
      data: {
        journalNo,
        journalDate: input.journalDate,
        refType: input.refType,
        refId: input.refId,
        narration: input.narration.slice(0, 255),
        status: 'POSTED',
        createdById: input.createdById,
        lines: {
          create: input.lines
            .filter((l) => l.debitPaise > 0n || l.creditPaise > 0n)
            .map((l) => {
              const accId = accountMap.get(l.accountCode);
              if (!accId) {
                throw new Error(`GL Account code ${l.accountCode} not found in chart of accounts`);
              }
              return {
                accountId: accId,
                debitPaise: l.debitPaise,
                creditPaise: l.creditPaise,
              };
            }),
        },
      },
      include: { lines: true },
    });

    return journal;
  },

  /**
   * Compute real-time Trial Balance across all ledger accounts
   */
  async getTrialBalance(asOfDate: Date = new Date()) {
    const client = db as any;
    if (!client.glAccount || !client.glLine) {
      return { accounts: [], totalDebitPaise: 0n, totalCreditPaise: 0n, isBalanced: true };
    }

    const accounts = await client.glAccount.findMany({
      include: {
        lines: {
          include: {
            journal: true,
          },
        },
      },
      orderBy: { code: 'asc' },
    });

    let totalDebit = 0n;
    let totalCredit = 0n;

    const report = accounts.map((acc: any) => {
      let debit = 0n;
      let credit = 0n;

      for (const line of acc.lines) {
        if (
          line.journal.status !== 'REVERSED' &&
          new Date(line.journal.journalDate) <= asOfDate
        ) {
          debit += BigInt(line.debitPaise);
          credit += BigInt(line.creditPaise);
        }
      }

      totalDebit += debit;
      totalCredit += credit;

      return {
        code: acc.code,
        name: acc.name,
        type: acc.type,
        normalBalance: acc.normalBalance,
        debitPaise: debit,
        creditPaise: credit,
        netBalancePaise: acc.normalBalance === 'DEBIT' ? debit - credit : credit - debit,
      };
    });

    return {
      accounts: report,
      totalDebitPaise: totalDebit,
      totalCreditPaise: totalCredit,
      isBalanced: totalDebit === totalCredit,
    };
  },
};
