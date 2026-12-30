// Implements: FR-CUS-09 | Screen: S-21 | Doc: docs/plans/2026-12-30-part10c-customer-360-lending-room.md §2-§6
// One customer's position: every screen that says "room" reads it from here.
import { todayInIndia } from '@/domain/dates';
import { db } from '@/server/db';
import { girviAccounts } from '@/server/services/girviAccount';
import { udhariDue } from '@/server/services/udhariDue';
import { getLiveDashboardRates } from '@/server/services/dailyRates';
import { heldValuePaise } from '@/server/services/girviPosition';
import { shopRulesFrom } from '@/domain/settings/shopRules';
import { answer, position, suggestions, type LendingInput } from '@/domain/lending/position';

const day = (d: Date) => d.toISOString().slice(0, 10);
const daysLate = (due: string, today: string) => Math.max(0, Math.round((Date.parse(today) - Date.parse(due)) / 86_400_000));
const rs = (paise: number) => `₹${Math.round(paise / 100).toLocaleString('en-IN')}`;

export const HOLD_ALL_PURPOSE = 'HOLD_ALL_DUES';

export interface PositionExtra {
  /** Ornaments about to be pledged, to show the answer including them */
  newGoldValuePaise?: number;
  newSilverValuePaise?: number;
}

export async function customerPosition(customerId: string, extra: PositionExtra = {}) {
  const customer = await db.customer.findUnique({ where: { id: customerId } });
  if (!customer) return null;
  const today = todayInIndia();

  const [loans, credits, orders, jangad, surplus, settings, rates, consent, guaranteed, twins] = await Promise.all([
    db.girviLoan.findMany({ where: { customerId }, include: { items: true }, orderBy: { date: 'asc' } }),
    db.customerCredit.findMany({ where: { customerId }, include: { payments: true }, orderBy: { agreementDate: 'asc' } }),
    db.customOrder.findMany({ where: { customerId, status: { notIn: ['DELIVERED', 'CANCELLED'] } } }),
    db.jangadVoucher.findMany({ where: { customerId, status: { not: 'CLOSED' } }, include: { items: true } }),
    db.surplusPayable.findMany({ where: { customerId, status: 'UNCLAIMED' } }),
    db.setting.findMany({ where: { key: { in: ['girvi.ltvLimitBp', 'girvi.silverLtvLimitBp', 'girvi.goldInterestBp', 'shop.rules'] } } }),
    getLiveDashboardRates(),
    db.consentRecord.findFirst({ where: { customerId, purpose: HOLD_ALL_PURPOSE }, orderBy: { createdAt: 'desc' } }),
    customer.phone
      ? db.customerCredit.findMany({ where: { guarantorPhone: customer.phone, customerId: { not: customerId }, status: { notIn: ['CLOSED', 'WRITTEN_OFF'] } }, include: { customer: { select: { name: true } } } })
      : [],
    customer.phone ? db.customer.findMany({ where: { phone: customer.phone, id: { not: customerId } }, select: { id: true, name: true } }) : [],
  ]);
  const rules = shopRulesFrom(Object.fromEntries(settings.map((r) => [r.key, r.value])));
  const own = customer.lendLimitBp === null ? null : customer.lendLimitBp / 100;

  const openLoans = loans.filter((l) => l.status === 'ACTIVE' || l.status === 'PARTIAL' || l.status === 'OVERDUE');
  const loanIds = loans.map((l) => l.id);
  const [accounts, holds, auctions] = await Promise.all([
    girviAccounts(openLoans, new Date(today)),
    db.repledgeLink.findMany({ where: { girviId: { in: loanIds }, returnedOn: null, loan: { status: { not: 'CLOSED' } } }, include: { loan: { select: { loanNo: true } } } }),
    db.girviLiquidationEvent.findMany({ where: { loanId: { in: loanIds } } }),
  ]);

  const tickets = openLoans.map((loan) => {
    const account = accounts.get(loan.id)!;
    const held = loan.items.filter((i) => !i.isReleased);
    const goldValuePaise = Number(heldValuePaise(held.filter((i) => i.metal !== 'SILVER'), rates));
    const silverValuePaise = Number(heldValuePaise(held.filter((i) => i.metal === 'SILVER'), rates));
    const principalPaise = Number(account.principalOpenPaise);
    const interestPaise = Number(account.interestDuePaise);
    const value = goldValuePaise + silverValuePaise;
    return {
      id: loan.id,
      loanNo: loan.loanNo,
      date: day(loan.date),
      dueDate: loan.dueDate ? day(loan.dueDate) : null,
      late: loan.dueDate ? day(loan.dueDate) < today : false,
      principalPaise,
      interestPaise,
      monthlyPaise: Math.round((principalPaise * Number(loan.interestRatePerMonthPct)) / 100),
      goldValuePaise,
      silverValuePaise,
      coverPct: value > 0 ? Math.round(((principalPaise + interestPaise) / value) * 1000) / 10 : null,
      withVendor: holds.find((h) => h.girviId === loan.id)?.loan.loanNo ?? null,
      items: held.map((i) => ({
        id: i.id,
        name: i.ornamentType,
        metal: i.metal,
        purity: i.purity,
        netGrams: i.netWeightMg / 1000,
        valuePaise: Number(heldValuePaise([i], rates)),
      })),
    };
  });

  const udhari = credits
    .filter((c) => c.status !== 'CLOSED' && c.status !== 'WRITTEN_OFF')
    .map((c) => {
      const due = udhariDue(c, today);
      const promised = day(c.promiseDate);
      return {
        id: c.id,
        creditNo: c.creditNo,
        totalPaise: Number(due.totalPaise),
        interestPaise: Number(due.interestPaise),
        promiseDate: promised,
        daysLate: daysLate(promised, today),
        // Grows only while interest is actually being charged on it
        monthlyPaise: due.interestPaise > 0n ? Math.round((Number(due.principalPaise) * Number(c.ratePerMonthPct)) / 100) : 0,
      };
    })
    .filter((u) => u.totalPaise > 0);

  // Their money held, less what is already spoken for by an order or goods on approval
  const bought = await db.oldGoldVoucher.findMany({ where: { customerId }, select: { id: true, voucherNo: true } });
  const refs = [customerId, ...bought.flatMap((b) => [b.id, b.voucherNo]), ...loans.map((l) => l.loanNo), ...credits.map((c) => c.id), ...jangad.map((j) => j.voucherNo), ...orders.flatMap((o) => [o.id, o.orderNo])];
  const money = await db.payment.findMany({ where: { refId: { in: refs } }, select: { id: true } });
  const lines = await db.glLine.findMany({ where: { account: { code: '2007' }, journal: { refId: { in: [...refs, ...money.map((m) => m.id)] } } }, select: { debitPaise: true, creditPaise: true } });
  const held2007 = lines.reduce((n, l) => n + Number(l.creditPaise - l.debitPaise), 0);
  const spoken = orders.reduce((n, o) => n + Number(o.advanceDepositPaise), 0) + jangad.reduce((n, j) => n + Number(j.securityDepositPaise), 0);

  const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
  const input: LendingInput = {
    goldValuePaise: sum(tickets.map((t) => t.goldValuePaise)) + (extra.newGoldValuePaise ?? 0),
    silverValuePaise: sum(tickets.map((t) => t.silverValuePaise)) + (extra.newSilverValuePaise ?? 0),
    goldLimitPct: own ?? rules.girviLtvPct,
    silverLimitPct: own ?? rules.girviSilverLtvPct,
    girviPrincipalPaise: sum(tickets.map((t) => t.principalPaise)),
    girviInterestPaise: sum(tickets.map((t) => t.interestPaise)),
    udhariPaise: sum(udhari.map((u) => u.totalPaise)),
    shortfallPaise: sum(auctions.map((a) => Number(a.deficitPaise))),
    freeAdvancePaise: Math.max(0, held2007 - spoken),
    surplusOwedPaise: sum(surplus.map((s) => Number(s.surplusPaise))),
    monthlyInterestPaise: sum(tickets.map((t) => t.monthlyPaise)) + sum(udhari.map((u) => u.monthlyPaise)),
    newRatePct: rules.girviRatePct,
  };

  // Something to settle before lending, in the shop's words
  const blockers: string[] = [];
  if (customer.tag === 'BLOCKED') blockers.push('This customer is blocked: the owner decides');
  if (customer.tag === 'RISK') blockers.push('Marked as a risk');
  for (const u of udhari.filter((x) => x.daysLate > 0)) blockers.push(`Udhari ${u.creditNo} (${rs(u.totalPaise)}) is ${u.daysLate} day(s) late`);
  for (const t of tickets.filter((x) => x.late)) blockers.push(`Ticket ${t.loanNo} is past its date: renew or settle it`);
  if (!customer.identityDocNumber) blockers.push('No ID on file');

  const notes: string[] = [];
  for (const t of tickets) {
    if (t.coverPct !== null && t.coverPct >= 100) notes.push(`${t.loanNo} owes more than its ornaments are worth`);
    if (t.withVendor) notes.push(`${t.loanNo} is with a vendor (${t.withVendor})`);
  }
  if (!rates.isToday) notes.push(rates.rateDate ? `Using the rate of ${rates.rateDate.split('-').reverse().join('/')}: set today's rate` : "Set today's metal rate");
  if (twins.length) notes.push(`Another record has the same phone (${twins.map((t) => t.name).join(', ')}): merge before deciding`);
  for (const g of guaranteed) notes.push(`Guarantees ${rs(Number(g.outstandingPrincipalPaise))} for ${g.customer.name} (not added)`);
  const waiting = loans.filter((l) => l.status === 'REDEEMED' && l.handoverState !== 'SETTLED');
  if (waiting.length) notes.push(`${waiting.map((l) => l.loanNo).join(', ')} paid, waiting to be handed back (not counted)`);
  if (orders.length) notes.push(`${orders.length} order(s) not yet delivered; their advance is not counted here`);
  const onApproval = jangad.flatMap((j) => j.items).filter((i) => i.status === 'WITH_CUSTOMER').length;
  if (onApproval) notes.push(`${onApproval} piece(s) of yours are with them on approval`);
  const writtenOff = credits.filter((c) => c.status === 'WRITTEN_OFF');
  if (writtenOff.length) notes.push(`${writtenOff.length} udhari written off earlier (not counted)`);

  const holdsAll = Boolean(consent && consent.granted && !consent.revokedAt);
  if (udhari.length && tickets.length && !holdsAll) notes.push(`Udhari ${rs(input.udhariPaise)} is not secured: no signed agreement to hold ornaments for it`);

  return {
    customer: { id: customer.id, name: customer.name, tag: customer.tag, ownLimitPct: own, ownLimitReason: customer.lendLimitReason },
    input,
    ...position(input),
    suggestions: suggestions(input),
    answer: answer(input, blockers),
    blockers,
    notes,
    holdsAll,
    tickets,
    udhari,
    goldRatePerGram: rates.girviBenchmarkGoldPerGram,
    asOf: today,
  };
}

export type CustomerPosition = NonNullable<Awaited<ReturnType<typeof customerPosition>>>;
