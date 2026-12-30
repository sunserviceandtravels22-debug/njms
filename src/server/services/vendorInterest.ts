// Implements: FR-REP-03 | Screen: S-55 | Doc: docs/plans/2026-12-29-part3-bills-receipts-khata-calculations.md §5
// What is owed to each financier today, using the same interest rule as customer girvi.
import { FlowKind, PayRefType, type Prisma, type RepledgeLoan } from '@prisma/client';
import { db } from '@/server/db';
import { calculateGirviAccount } from '@/domain/interest/girviAccount';
import type { InterestMode } from '@/domain/interest/girviInterest';

type Client = Prisma.TransactionClient | typeof db;

const PRINCIPAL: FlowKind = FlowKind.REPLEDGE_PRINCIPAL_OUT;

/** Money paid back to financiers, per loan. Reversed payments are left out. */
export async function vendorPayments(client: Client, loanIds: string[]) {
  const rows = await client.payment.findMany({
    where: { refType: PayRefType.REPLEDGE, refId: { in: loanIds }, flowKind: { in: [PRINCIPAL, FlowKind.REPLEDGE_INTEREST_OUT] } },
  });
  const reversed = new Set(rows.map((r) => r.reversedOfId).filter(Boolean));
  return rows.filter((r) => !r.reversedOfId && !reversed.has(r.id));
}

export const principalPaid = (payments: Array<{ flowKind: FlowKind | null; amountPaise: bigint }>) =>
  payments.filter((p) => p.flowKind === PRINCIPAL).reduce((n, p) => n + p.amountPaise, 0n);

function modeOf(loan: RepledgeLoan): InterestMode {
  if (loan.interestType !== 'COMPOUND') return 'SIMPLE';
  if (loan.compounding === 'MONTHLY') return 'COMPOUND_MONTHLY';
  return loan.compounding === 'HALF_YEARLY' ? 'COMPOUND_HALF_YEARLY' : 'COMPOUND_YEARLY';
}

export async function vendorAccounts(client: Client, loans: RepledgeLoan[], asOfDate: string) {
  const payments = await vendorPayments(client, loans.map((l) => l.id));

  return new Map(
    loans.map((loan) => {
      const ratePerMonthPct = loan.interestType === 'NONE' ? 0 : loan.ratePeriod === 'YEAR' ? loan.rateBp / 1200 : loan.rateBp / 100;
      const account = calculateGirviAccount({
        advances: [
          {
            id: loan.id,
            seqNo: 1,
            kind: 'ORIGINAL',
            date: loan.date ?? loan.createdAt,
            amountPaise: loan.principalPaise,
            ratePerMonthPct,
            interestMode: modeOf(loan),
          },
        ],
        receipts: payments
          .filter((p) => p.refId === loan.id)
          .map((p) => ({
            date: p.businessDate,
            principalPaise: p.flowKind === PRINCIPAL ? p.amountPaise : 0n,
            interestPaise: p.flowKind === PRINCIPAL ? 0n : p.amountPaise,
          })),
        asOfDate,
        partialMonthRule: loan.partialRule,
        minMonths: loan.minMonths,
      });
      return [loan.id, account] as const;
    }),
  );
}

/** Principal and interest still owed on one lot. A lot is closed only when both are nil. */
export async function vendorOwed(client: Client, loan: RepledgeLoan, asOfDate: string) {
  const account = (await vendorAccounts(client, [loan], asOfDate)).get(loan.id)!;
  return { principalPaise: account.principalOpenPaise, interestPaise: account.interestDuePaise };
}
