// Implements: FR-SET-03 | Screen: S-90 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §31
// Girvi loans and udhari that already existed before this app. No cash moves and nothing is
// posted to accounts: the opening balance totals already carry these amounts.
import { GirviStatus, Metal, type Prisma } from '@prisma/client';
import { db } from '@/server/db';
import { PostingRules } from '@/server/services/postingRules';
import { getLiveDashboardRates } from '@/server/services/dailyRates';
import { calculateGirviItemValuation, parsePurityToPctAndPpt } from '@/domain/girvi/girviValuation';
import { rupeesToPaise } from '@/domain/money';
import { gramsToMg } from '@/domain/weight';
import { dayNumber } from '@/server/services/numbers';

/** Marks a ledger row that records what was paid before the loan was entered here. */
export const PAID_BEFORE_APP = 'Paid before NJMS';

export class OpeningEntryError extends Error {}

export interface OldGirviInput {
  customerId: string;
  loanNo?: string;
  loanDate: string;
  lentRupees: number;
  ratePerMonthPct: number;
  interestMode?: string;
  repaidRupees?: number;
  interestPaidRupees?: number;
  paidOn?: string;
  items: Array<{ name: string; metal: 'GOLD' | 'SILVER'; purity: string; grossGrams: number; netGrams: number }>;
}

const need = (ok: unknown, message: string) => {
  if (!ok) throw new OpeningEntryError(message);
};

export async function enterOldGirvi(input: OldGirviInput, userId: string) {
  const lent = rupeesToPaise(input.lentRupees || 0);
  const repaid = rupeesToPaise(input.repaidRupees || 0);
  const interestPaid = rupeesToPaise(input.interestPaidRupees || 0);
  need(input.customerId, 'Choose a customer');
  need(input.loanDate, 'Enter the date the loan was given');
  need(lent > 0n, 'Enter the amount lent');
  need(input.ratePerMonthPct >= 0, 'Enter the interest rate');
  need(repaid >= 0n && repaid < lent, 'Principal repaid must be less than the amount lent');
  need(interestPaid >= 0n, 'Interest paid cannot be negative');
  need(!(repaid > 0n || interestPaid > 0n) || input.paidOn, 'Enter the date of the last payment');
  need(input.items?.length && input.items.every((i) => i.name?.trim() && i.grossGrams > 0), 'Each ornament needs a name and weight');

  const date = new Date(input.loanDate);
  const due = new Date(date);
  due.setFullYear(due.getFullYear() + 2);
  const mode = input.interestMode || 'COMPOUND_YEARLY';
  const outstanding = lent - repaid;
  const rates = await getLiveDashboardRates();
  const loanNo = input.loanNo?.trim() || (await dayNumber(db, 'OLD', 'opening_girvi', date));

  return db.$transaction(async (tx) => {
    need(!(await tx.girviLoan.findUnique({ where: { loanNo } })), `Girvi No. ${loanNo} already exists`);
    const loan = await tx.girviLoan.create({
      data: {
        loanNo,
        customerId: input.customerId,
        date,
        dueDate: due,
        principalPaise: outstanding,
        interestRatePerMonthPct: input.ratePerMonthPct,
        interestMode: mode,
        status: repaid > 0n ? GirviStatus.PARTIAL : GirviStatus.ACTIVE,
        notes: 'Entered from the paper books',
        createdById: userId,
      },
    });
    await tx.girviTranche.create({
      data: {
        girviId: loan.id,
        seqNo: 1,
        kind: 'ORIGINAL',
        principalOpenPaise: outstanding,
        interestType: mode === 'SIMPLE' ? 'SIMPLE' : 'COMPOUND',
        ratePerMonthPct: input.ratePerMonthPct,
        compounding:
          mode === 'SIMPLE' ? 'SIMPLE' : mode === 'COMPOUND_HALF_YEARLY' ? 'HALF_YEARLY' : mode === 'COMPOUND_MONTHLY' ? 'MONTHLY' : 'YEARLY',
        startDate: date,
        dueDate: due,
        status: 'OPEN',
      },
    });

    const collateral = [];
    for (const item of input.items) {
      const purity = parsePurityToPctAndPpt(item.purity, item.metal);
      const netGrams = item.netGrams > 0 ? Math.min(item.netGrams, item.grossGrams) : item.grossGrams;
      const value = calculateGirviItemValuation({
        metal: item.metal,
        grossWeightGrams: item.grossGrams,
        stoneDeductionGrams: item.grossGrams - netGrams,
        purityPct: purity.purityPct,
        fineRateRupeesPerGram: item.metal === 'SILVER' ? rates.silver999PerGram : rates.gold24PerGram,
      });
      const grossMg = gramsToMg(item.grossGrams);
      const netMg = gramsToMg(netGrams);
      await tx.girviItem.create({
        data: {
          girviLoanId: loan.id,
          ornamentType: item.name.trim(),
          metal: item.metal === 'SILVER' ? Metal.SILVER : Metal.GOLD,
          purity: (item.purity || `${purity.purityPct}%`).slice(0, 20),
          grossWeightMg: grossMg,
          stoneWeightMg: grossMg - netMg,
          netWeightMg: netMg,
          valuationPaise: rupeesToPaise(value.fullMetalValueRupees),
        },
      });
      collateral.push({
        metal: item.metal,
        purityPpt: purity.purityPpt,
        grossWeightMg: grossMg,
        fineWeightMg: Math.round((netMg * purity.purityPpt) / 1000),
      });
    }
    await PostingRules.postGirviOpen(tx, {
      loanId: loan.id,
      businessDate: date,
      items: collateral,
      disbursedPaise: 0n,
      byUserId: userId,
    });

    if (repaid > 0n || interestPaid > 0n) {
      await tx.girviInterestLedger.create({
        data: {
          girviId: loan.id,
          periodStart: date,
          periodEnd: new Date(input.paidOn as string),
          openingPrincipalPaise: lent,
          interestMode: mode,
          ratePerMonthPct: input.ratePerMonthPct,
          accruedInterestPaise: interestPaid,
          paidInterestPaise: interestPaid,
          waivedReason: PAID_BEFORE_APP,
          closingPrincipalPaise: outstanding,
        },
      });
    }
    return loan;
  });
}

export interface OldUdhariInput {
  customerId: string;
  owedRupees: number;
  agreementDate: string;
  promiseDate?: string;
  ratePerMonthPct?: number;
  note?: string;
}

export async function enterOldUdhari(input: OldUdhariInput, userId: string, tx: Prisma.TransactionClient | typeof db = db) {
  const owed = rupeesToPaise(input.owedRupees || 0);
  need(input.customerId, 'Choose a customer');
  need(owed > 0n, 'Enter the amount still owed');
  need(input.agreementDate, 'Enter the date of the udhari');
  const rate = input.ratePerMonthPct || 0;
  return tx.customerCredit.create({
    data: {
      creditNo: await dayNumber(tx, 'OB', 'opening_udhari'),
      customerId: input.customerId,
      principalPaise: owed,
      outstandingPrincipalPaise: owed,
      agreementDate: new Date(input.agreementDate),
      promiseDate: new Date(input.promiseDate || input.agreementDate),
      chargeInterestIfOverdue: rate > 0,
      ratePerMonthPct: rate,
      notes: `Entered from the paper books${input.note ? `: ${input.note}` : ''}`,
      createdById: userId,
    },
  });
}
