// Implements: FR-GIR-12 | Screen: S-52 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §3.3, §3.4
// For one ticket: its account line by line, how the leverage is worked out, and plain suggestions.
import type { GirviItem, GirviLoan } from '@prisma/client';
import { todayInIndia } from '@/domain/dates';
import { db } from '@/server/db';
import { girviAccount } from '@/server/services/girviAccount';
import { parsePurityToPctAndPpt } from '@/domain/girvi/girviValuation';

export interface AccountLine {
  date: string;
  what: string;
  rupees: number;
  principalAfter: number;
  interestAfter: number;
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
const rupees = (p: bigint) => Number(p) / 100;

export async function accountLines(loan: GirviLoan): Promise<AccountLine[]> {
  const [payments, waivers] = await Promise.all([
    db.payment.findMany({ where: { refType: 'GIRVI', refId: loan.loanNo }, orderBy: [{ businessDate: 'asc' }, { createdAt: 'asc' }] }),
    db.girviInterestLedger.findMany({ where: { girviId: loan.id, waivedInterestPaise: { gt: 0 } } }),
  ]);
  type Event = { date: string; at: number; what: string; paise: bigint; principal: bigint };
  const events: Event[] = payments.map((p) => {
    const sign = p.direction === 'OUT' && p.flowKind === 'GIRVI_LOAN_OUT' ? 1n : -1n;
    const reversal = Boolean(p.reversedOfId);
    const principalMove = p.flowKind === 'GIRVI_LOAN_OUT' ? p.amountPaise * sign : p.flowKind === 'GIRVI_PRINCIPAL_IN' ? p.amountPaise * (reversal ? 1n : -1n) : 0n;
    const words: Record<string, string> = { GIRVI_LOAN_OUT: 'Money given', GIRVI_PRINCIPAL_IN: 'Principal paid', GIRVI_INTEREST_IN: 'Interest paid', REFUND: 'Paid back', OTHER_INCOME: 'Charge' };
    return {
      date: iso(p.businessDate),
      at: p.createdAt.getTime(),
      what: `${reversal ? 'Reversed: ' : ''}${words[p.flowKind ?? ''] ?? 'Entry'}${p.note ? ` · ${p.note}` : ''}`,
      paise: p.amountPaise,
      principal: p.flowKind === 'GIRVI_LOAN_OUT' && reversal ? -p.amountPaise : principalMove,
    };
  });
  for (const w of waivers) events.push({ date: iso(w.periodEnd), at: w.createdAt.getTime(), what: `Interest waived${w.waivedReason ? ` · ${w.waivedReason}` : ''}`, paise: w.waivedInterestPaise, principal: 0n });
  events.sort((a, b) => a.date.localeCompare(b.date) || a.at - b.at);

  let principal = 0n;
  const out: AccountLine[] = [];
  for (const e of events.slice(-60)) {
    principal += e.principal;
    const account = await girviAccount(loan, e.date);
    out.push({ date: e.date, what: e.what, rupees: rupees(e.paise), principalAfter: rupees(principal), interestAfter: rupees(account.interestDuePaise) });
  }
  return out;
}

/** What each ornament held adds to the value, at the girvi rate. */
export function valueWorking(items: GirviItem[], rates: { girviBenchmarkGoldPerGram: number; girviBenchmarkSilverPerGram: number }) {
  return items
    .filter((i) => !i.isReleased)
    .map((i) => {
      const metal = i.metal === 'SILVER' ? 'SILVER' : 'GOLD';
      const pct = parsePurityToPctAndPpt(i.purity, metal).purityPct;
      const rate = metal === 'SILVER' ? rates.girviBenchmarkSilverPerGram : rates.girviBenchmarkGoldPerGram;
      const netGrams = i.netWeightMg / 1000;
      return `${i.ornamentType}: ${netGrams.toFixed(3)} g × ${pct}% × ₹${rate.toLocaleString('en-IN')} = ₹${Math.round((netGrams * pct * rate) / 100).toLocaleString('en-IN')}`;
    });
}

export async function ticketSuggestions(input: {
  loan: GirviLoan & { items: GirviItem[] };
  principalPaise: bigint;
  interestPaise: bigint;
  valuePaise: bigint;
  limitPct: number;
}): Promise<string[]> {
  const { loan, principalPaise, interestPaise, valuePaise, limitPct } = input;
  const today = todayInIndia();
  const days = (from: Date) => Math.round((Date.parse(today) - Date.parse(iso(from))) / 86_400_000);
  const rs = (p: bigint | number) => `₹${Math.round(Number(p) / 100).toLocaleString('en-IN')}`;
  const [lastInterest, lastContact] = await Promise.all([
    db.payment.findFirst({ where: { refType: 'GIRVI', refId: loan.loanNo, flowKind: 'GIRVI_INTEREST_IN', reversedOfId: null }, orderBy: { businessDate: 'desc' } }),
    db.customerContactLog.findFirst({ where: { customerId: loan.customerId }, orderBy: { calledAt: 'desc' } }),
  ]);
  const out: string[] = [];

  const unpaidFor = Math.floor(days(lastInterest?.businessDate ?? loan.date) / 30);
  if (interestPaise > 0n && unpaidFor >= 3) out.push(`Interest of ${rs(interestPaise)} is unpaid for ${unpaidFor} months. Ask for it before it compounds.`);

  const ceiling = (Number(valuePaise) * limitPct) / 100;
  const monthly = (Number(principalPaise) * Number(loan.interestRatePerMonthPct)) / 100;
  const room = ceiling - Number(principalPaise + interestPaise);
  if (room > 0 && monthly > 0 && room / monthly <= 6) out.push(`Reaches the limit in about ${Math.max(1, Math.round(room / monthly))} month(s) if nothing is paid.`);
  if (room <= 0 && valuePaise > 0n) out.push(`Over the limit by ${rs(-room)}. Ask for a part payment.`);

  if (loan.dueDate && days(loan.dueDate) > 0 && (!lastContact || days(lastContact.calledAt) > 30)) out.push(`Past due ${days(loan.dueDate)} days, with no contact in the last month.`);

  const thenValue = loan.items.filter((i) => !i.isReleased).reduce((n, i) => n + i.valuationPaise, 0n);
  if (thenValue > 0n && valuePaise > thenValue) {
    const more = (Number(valuePaise - thenValue) * limitPct) / 100;
    if (more >= 100_000) out.push(`The metal has gone up: about ${rs(more)} more room than when it was given.`);
  }
  return out;
}
