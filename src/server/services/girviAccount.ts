// Implements: FR-GIR-05, FR-GIR-07 | Screen: S-52 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §7
// Loads a girvi loan's top-ups, receipts and waivers and works out what is due.
import { FlowKind, PayRefType, type Prisma } from '@prisma/client';
import { db } from '@/server/db';
import { PAID_BEFORE_APP } from '@/server/services/openingEntries';
import {
  calculateGirviAccount,
  type GirviAccount,
  type GirviAccountInput,
  type GirviAdvance,
} from '@/domain/interest/girviAccount';
import type { InterestMode, PartialMonthRule } from '@/domain/interest/girviInterest';

export interface GirviAccountLoan {
  id: string;
  loanNo: string;
  date: Date;
  principalPaise: bigint;
  interestRatePerMonthPct: unknown;
  interestMode: string | null;
  partialMonthRule: string | null;
  minMonths: number | null;
  gracePeriodDays: number | null;
  status: string;
}

const SAME_SAVE_MS = 10_000; // rows written by one save carry near-identical createdAt

const trancheMode = (t: { interestType: unknown; compounding: unknown }): InterestMode => {
  const compounding = String(t.compounding);
  if (String(t.interestType) === 'SIMPLE' || compounding === 'SIMPLE') return 'SIMPLE';
  if (compounding === 'HALF_YEARLY') return 'COMPOUND_HALF_YEARLY';
  if (compounding === 'MONTHLY') return 'COMPOUND_MONTHLY';
  return 'COMPOUND_YEARLY';
};

type Options = { interestMode?: InterestMode; client?: Prisma.TransactionClient };

/** Everything the calculator needs for each loan, so a screen can recalculate for another date. */
export async function girviAccountInputs(
  loans: GirviAccountLoan[],
  options: Options = {},
): Promise<Map<string, Omit<GirviAccountInput, 'asOfDate'>>> {
  const client = options.client ?? db;
  const ids = loans.map((l) => l.id);
  const loanNos = loans.map((l) => l.loanNo);

  const [tranches, payments, waivers] = await Promise.all([
    client.girviTranche.findMany({ where: { girviId: { in: ids } }, orderBy: { seqNo: 'asc' } }),
    client.payment.findMany({
      where: {
        refType: PayRefType.GIRVI,
        refId: { in: loanNos },
        flowKind: { in: [FlowKind.GIRVI_LOAN_OUT, FlowKind.GIRVI_PRINCIPAL_IN, FlowKind.GIRVI_INTEREST_IN] },
      },
    }),
    client.girviInterestLedger.findMany({
      where: { girviId: { in: ids }, OR: [{ waivedInterestPaise: { gt: 0 } }, { waivedReason: PAID_BEFORE_APP }] },
    }),
  ]);

  const reversed = new Set(payments.map((p) => p.reversedOfId).filter(Boolean));
  const live = payments.filter((p) => !p.reversedOfId && !reversed.has(p.id));

  return new Map(
    loans.map((loan) => {
      const own = tranches.filter((t) => t.girviId === loan.id);
      const renewal = [...own].reverse().find((t) => t.kind === 'RENEWAL');
      const after = renewal ? renewal.createdAt.getTime() + SAME_SAVE_MS : 0;
      const moved = live.filter((p) => p.refId === loan.loanNo && p.createdAt.getTime() > after);
      const received = moved.filter((p) => p.flowKind !== FlowKind.GIRVI_LOAN_OUT);

      const topUps: GirviAdvance[] = own
        .filter((t) => t.kind === 'TOPUP' && (!renewal || t.seqNo > renewal.seqNo))
        .map((t) => {
          const paidOut = moved
            .filter((p) => p.flowKind === FlowKind.GIRVI_LOAN_OUT && Math.abs(p.createdAt.getTime() - t.createdAt.getTime()) <= SAME_SAVE_MS)
            .reduce((n, p) => n + p.amountPaise, 0n);
          return {
            id: t.id,
            seqNo: t.seqNo,
            kind: t.kind,
            date: t.startDate,
            amountPaise: paidOut || t.principalOpenPaise,
            ratePerMonthPct: Number(t.ratePerMonthPct),
            interestMode: options.interestMode ?? trancheMode(t),
          };
        });

      const beforeApp = waivers.filter((w) => w.girviId === loan.id && w.waivedReason === PAID_BEFORE_APP && w.createdAt.getTime() > after);

      // What was first lent: today's principal plus everything repaid, less the top-ups.
      const repaid =
        received.filter((p) => p.flowKind === FlowKind.GIRVI_PRINCIPAL_IN).reduce((n, p) => n + p.amountPaise, 0n) +
        beforeApp.reduce((n, w) => n + w.openingPrincipalPaise - w.closingPrincipalPaise, 0n);
      const first = renewal ?? own.find((t) => t.kind === 'ORIGINAL');
      const base: GirviAdvance = {
        id: first?.id ?? loan.id,
        seqNo: first?.seqNo ?? 1,
        kind: first?.kind ?? 'ORIGINAL',
        date: first?.startDate ?? loan.date,
        amountPaise: loan.principalPaise + repaid - topUps.reduce((n, t) => n + t.amountPaise, 0n),
        ratePerMonthPct: Number(first?.ratePerMonthPct ?? loan.interestRatePerMonthPct),
        interestMode:
          options.interestMode ?? (first ? trancheMode(first) : ((loan.interestMode as InterestMode) || 'COMPOUND_YEARLY')),
      };

      const closed = loan.status !== 'ACTIVE' && loan.status !== 'PARTIAL' && loan.status !== 'OVERDUE';
      const input = {
        advances: closed ? [] : [base, ...topUps],
        receipts: [
          ...received.map((p) => ({
            date: p.businessDate,
            principalPaise: p.flowKind === FlowKind.GIRVI_PRINCIPAL_IN ? p.amountPaise : 0n,
            interestPaise: p.flowKind === FlowKind.GIRVI_INTEREST_IN ? p.amountPaise : 0n,
          })),
          ...waivers
            .filter((w) => w.girviId === loan.id && w.waivedReason !== PAID_BEFORE_APP && w.createdAt.getTime() > after && !(w.paymentId && reversed.has(w.paymentId)))
            .map((w) => ({ date: w.periodEnd, principalPaise: 0n, interestPaise: w.waivedInterestPaise })),
          ...beforeApp.map((w) => ({
            date: w.periodEnd,
            principalPaise: w.openingPrincipalPaise - w.closingPrincipalPaise,
            interestPaise: w.paidInterestPaise,
          })),
        ],
        partialMonthRule: (loan.partialMonthRule as PartialMonthRule) || 'PRORATA_DAYS',
        minMonths: loan.minMonths ?? 1,
        gracePeriodDays: loan.gracePeriodDays ?? 0,
      };
      return [loan.id, input] as const;
    }),
  );
}

export async function girviAccounts(
  loans: GirviAccountLoan[],
  asOfDate: Date | string,
  options: Options = {},
): Promise<Map<string, GirviAccount>> {
  const inputs = await girviAccountInputs(loans, options);
  return new Map([...inputs].map(([id, input]) => [id, calculateGirviAccount({ ...input, asOfDate })]));
}

export async function girviAccount(
  loan: GirviAccountLoan,
  asOfDate: Date | string,
  options?: Options,
): Promise<GirviAccount> {
  return (await girviAccounts([loan], asOfDate, options)).get(loan.id) as GirviAccount;
}
