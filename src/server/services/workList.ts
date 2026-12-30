// Implements: FR-HOM-05 | Screen: S-05 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §10
// One list of everything that needs a person, read from the records each time. Nothing
// about a matter is copied, so it cannot go stale: it leaves when its cause is gone.
import { todayInIndia } from '@/domain/dates';
import { instalmentState } from '@/domain/credit/standing';
import { judge } from '@/domain/inventory/tray';
import { shopRulesFrom } from '@/domain/settings/shopRules';
import { shopInfoFrom } from '@/domain/settings/shopInfo';
import { LEVELS, nextStep, rank, stateOf, type Group, type Level, type Note, type State, type WorkItem } from '@/domain/work/work';
import { db } from '@/server/db';
import { getLiveDashboardRates } from '@/server/services/dailyRates';
import { dayRow, unclosedDays } from '@/server/services/days';
import { girviAccounts } from '@/server/services/girviAccount';
import { heldValuePaise } from '@/server/services/girviPosition';
import { IN_KEEPING } from '@/server/services/places';
import { tolerances } from '@/server/services/trays';
import { udhariDue } from '@/server/services/udhariDue';
import { vendorAccounts } from '@/server/services/vendorInterest';

const DAY = 86_400_000;
const rs = (paise: number) => `₹${Math.round(paise / 100).toLocaleString('en-IN')}`;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const dmy = (s: string) => s.split('-').reverse().join('/');
const person = (c?: { id: string; name: string; phone: string } | null) => ({ customerId: c?.id ?? null, customerName: c?.name ?? null, phone: c?.phone ?? null });
const PERSON = { select: { id: true, name: true, phone: true } } as const;

async function context() {
  const today = todayInIndia();
  const settings = Object.fromEntries((await db.setting.findMany()).map((r) => [r.key, r.value]));
  const rules = shopRulesFrom(settings);
  const late = (date: Date | null | undefined) => (date ? Math.round((Date.parse(today) - Date.parse(iso(date))) / DAY) : 0);
  return { today, date: new Date(today), settings, rules, late };
}
type Ctx = Awaited<ReturnType<typeof context>>;

type Draft = Omit<WorkItem, 'key' | 'rule' | 'label' | 'group'> & { id: string };
interface Rule {
  id: string;
  label: string;
  group: Group;
  /** Only the owner and managers see money the shop owes and the state of the books */
  bossOnly?: boolean;
  run: (ctx: Ctx) => Promise<Draft[]>;
}

const one = (id: string, level: Level, title: string, why: string, href: string, more: Partial<Draft> = {}): Draft => ({ id, level, title, why, href, amountPaise: 0, days: 0, ...more });

const openLoans = () => db.girviLoan.findMany({ where: { status: { in: ['ACTIVE', 'PARTIAL', 'OVERDUE'] } }, include: { items: true, customer: PERSON } });
const openCredits = () => db.customerCredit.findMany({ where: { status: { in: ['OPEN', 'PARTIAL'] } }, include: { payments: true, customer: PERSON } });

export const WORK_RULES: Rule[] = [
  {
    id: 'udhari-due',
    label: 'Udhari due or late',
    group: 'COLLECT',
    async run(ctx) {
      return (await openCredits()).flatMap((c) => {
        const days = ctx.late(c.promiseDate);
        const amount = Number(udhariDue(c, ctx.today).totalPaise);
        if (days < 0 || amount <= 0) return [];
        const band = days === 0 ? 'due today' : days <= 7 ? `${days} day(s) late` : days <= 30 ? `${days} days late (8 to 30)` : days <= 90 ? `${days} days late (31 to 90)` : `${days} days late (over 90)`;
        return [
          one(c.id, days > 90 ? 'NOW' : 'TODAY', `${c.customer.name} · ${rs(amount)}`, `Udhari ${c.creditNo}, ${band}`, `/customers/${c.customerId}#UDHARI`, {
            ...person(c.customer),
            amountPaise: amount,
            days,
            next: nextStep(days, ctx.rules.udhariStepDays, ['Send a message', 'Call', 'Call and take a promise', 'Visit', 'Owner decides']),
          }),
        ];
      });
    },
  },
  {
    id: 'instalment',
    label: 'Instalment missed',
    group: 'COLLECT',
    async run(ctx) {
      const rows = await db.customerCredit.findMany({ where: { status: { in: ['OPEN', 'PARTIAL'] }, instalmentPaise: { not: null }, disputedNote: null }, include: { customer: PERSON } });
      return rows.flatMap((c) => {
        const plan = instalmentState({ eachPaise: Number(c.instalmentPaise), everyDays: c.instalmentEveryDays ?? 30, start: iso(c.instalmentStart ?? c.agreementDate) }, Number(c.principalPaise), Number(c.paidPrincipalPaise), ctx.today);
        if (!plan.missed) return [];
        return [one(c.id, 'TODAY', `${c.customer.name} · ${plan.missed} instalment(s) missed`, `Udhari ${c.creditNo}, ${rs(Number(c.instalmentPaise))} each`, `/customers/${c.customerId}#UDHARI`, { ...person(c.customer), amountPaise: plan.missed * Number(c.instalmentPaise) })];
      });
    },
  },
  {
    id: 'cheque-bounced',
    label: 'Cheque bounced',
    group: 'COLLECT',
    async run(ctx) {
      const rows = await db.creditPayment.findMany({ where: { chequeStatus: 'BOUNCED', paymentDate: { gte: new Date(ctx.date.getTime() - 30 * DAY) } }, include: { credit: { include: { customer: PERSON } } } });
      return rows
        .filter((p) => Number(p.credit.outstandingPrincipalPaise) > 0)
        .map((p) => one(p.id, 'NOW', `${p.credit.customer.name} · cheque ${p.chequeNo ?? ''} bounced`, `On udhari ${p.credit.creditNo}`, `/customers/${p.credit.customerId}#UDHARI`, { ...person(p.credit.customer), amountPaise: Number(p.amountPaise), days: ctx.late(p.paymentDate) }));
    },
  },
  {
    id: 'cheque-pending',
    label: 'Cheque to clear',
    group: 'COLLECT',
    async run(ctx) {
      const rows = await db.payment.findMany({ where: { chequeStatus: 'PENDING', direction: 'IN', reversedOfId: null } });
      return rows.map((p) => one(p.id, 'TODAY', `${p.party ?? 'Cheque'} · ${rs(Number(p.amountPaise))}`, `Cheque ${p.chequeNo ?? ''} of ${dmy(iso(p.businessDate))} not marked cleared`, '/cashbook', { amountPaise: Number(p.amountPaise), days: ctx.late(p.businessDate) }));
    },
  },
  {
    id: 'upi-pending',
    label: 'UPI or card not arrived',
    group: 'COLLECT',
    bossOnly: true,
    async run(ctx) {
      const rows = await db.payment.findMany({ where: { mode: { in: ['UPI', 'CARD'] }, direction: 'IN', utrChecked: false, reversedOfId: null, businessDate: { lt: new Date(ctx.date.getTime() - 2 * DAY), gte: new Date(ctx.date.getTime() - 90 * DAY) } } });
      if (!rows.length) return [];
      const total = rows.reduce((n, p) => n + Number(p.amountPaise), 0);
      return [one('all', 'TODAY', `${rows.length} UPI or card receipt(s) not confirmed in the bank`, `${rs(total)}, older than 2 days`, '/cashbook', { amountPaise: total })];
    },
  },
  {
    id: 'girvi-due',
    label: 'Girvi due or past due',
    group: 'COLLECT',
    async run(ctx) {
      const soon = ctx.rules.girviDueSoonDays;
      const loans = (await openLoans()).filter((l) => l.dueDate && ctx.late(l.dueDate) >= -soon);
      const accounts = await girviAccounts(loans, ctx.date);
      return loans.map((l) => {
        const days = ctx.late(l.dueDate);
        const amount = Number(accounts.get(l.id)!.totalPayablePaise);
        return one(l.id, days > 30 ? 'NOW' : days >= 0 ? 'TODAY' : 'SOON', `${l.customer.name} · ${rs(amount)}`, `Girvi ${l.loanNo} ${days > 0 ? `${days} days past its date` : days === 0 ? 'is due today' : `due in ${-days} days`}`, `/girvi?search=${l.loanNo}&open=${l.id}`, {
          ...person(l.customer),
          amountPaise: amount,
          days,
          next: days >= 0 ? nextStep(days, ctx.rules.girviStepDays, ['Send a message', 'Call', 'First notice', 'Second notice', 'Final notice', 'Owner: renew or auction']) : null,
        });
      });
    },
  },
  {
    id: 'over-limit',
    label: 'Over the lending limit',
    group: 'COLLECT',
    async run(ctx) {
      const [loans, credits, rates] = await Promise.all([openLoans(), openCredits(), getLiveDashboardRates()]);
      const accounts = await girviAccounts(loans, ctx.date);
      // Once per customer: everything owed against everything held
      const people = new Map<string, { customer: (typeof loans)[number]['customer']; owed: number; value: number }>();
      for (const l of loans) {
        const p = people.get(l.customerId) ?? { customer: l.customer, owed: 0, value: 0 };
        p.owed += Number(accounts.get(l.id)!.totalPayablePaise);
        p.value += Number(heldValuePaise(l.items, rates));
        people.set(l.customerId, p);
      }
      for (const c of credits) {
        const p = people.get(c.customerId);
        if (p) p.owed += Number(udhariDue(c, ctx.today).totalPaise);
      }
      return [...people.values()]
        .filter((p) => p.value > 0 && p.owed > (p.value * ctx.rules.girviLtvPct) / 100)
        .map((p) => {
          const under = p.owed >= p.value;
          return one(p.customer.id, under ? 'NOW' : 'TODAY', `${p.customer.name} · owes ${rs(p.owed)}`, under ? `More than the metal held (${rs(p.value)})` : `${Math.round((p.owed / p.value) * 100)}% of the metal held, limit ${ctx.rules.girviLtvPct}%`, `/customers/${p.customer.id}`, {
            ...person(p.customer),
            amountPaise: p.owed,
          });
        });
    },
  },
  {
    id: 'girvi-interest',
    label: 'Girvi interest unpaid for long',
    group: 'COLLECT',
    async run(ctx) {
      const months = ctx.rules.girviUnpaidMonths;
      const before = new Date(ctx.date.getTime() - months * 30 * DAY);
      const loans = (await openLoans()).filter((l) => l.date < before && (!l.dueDate || ctx.late(l.dueDate) < 0));
      const [accounts, paid] = await Promise.all([
        girviAccounts(loans, ctx.date),
        db.payment.findMany({ where: { refType: 'GIRVI', refId: { in: loans.map((l) => l.loanNo) }, flowKind: 'GIRVI_INTEREST_IN', reversedOfId: null, businessDate: { gte: before } }, select: { refId: true } }),
      ]);
      const recent = new Set(paid.map((p) => p.refId));
      return loans
        .filter((l) => !recent.has(l.loanNo) && accounts.get(l.id)!.interestDuePaise > 0n)
        .map((l) => one(l.id, 'SOON', `${l.customer.name} · interest ${rs(Number(accounts.get(l.id)!.interestDuePaise))}`, `Girvi ${l.loanNo}: no interest for over ${months} months`, `/girvi?search=${l.loanNo}&open=${l.id}`, { ...person(l.customer), amountPaise: Number(accounts.get(l.id)!.interestDuePaise) }));
    },
  },
  {
    id: 'order-ready',
    label: 'Order ready, not collected',
    group: 'COLLECT',
    async run(ctx) {
      const rows = await db.customOrder.findMany({ where: { status: 'READY_IN_SHOP' }, include: { customer: PERSON } });
      return rows.map((o) => {
        const days = ctx.late(o.updatedAt);
        return one(o.id, days > 7 ? 'TODAY' : 'SOON', `${o.customer.name} · ${o.ornamentTitle}`, `Order ${o.orderNo} ready for ${days} day(s)`, `/orders/custom?search=${o.orderNo}`, { ...person(o.customer), days, next: nextStep(days, [1, 7, 30], ['Send a message', 'Send a message', 'Call', 'Owner decides']) });
      });
    },
  },
  {
    id: 'vendor-due',
    label: 'Vendor girvi to pay',
    group: 'PAY',
    bossOnly: true,
    async run(ctx) {
      const lots = await db.repledgeLoan.findMany({ where: { status: { in: ['PLANNED', 'ACTIVE', 'PARTIAL'] } } });
      const accounts = await vendorAccounts(db, lots, ctx.today);
      const paid = await db.payment.findMany({ where: { refType: 'REPLEDGE', refId: { in: lots.map((l) => l.id) }, flowKind: 'REPLEDGE_INTEREST_OUT', reversedOfId: null }, orderBy: { businessDate: 'desc' } });
      return lots.flatMap((l) => {
        const a = accounts.get(l.id)!;
        const owed = Number(a.principalOpenPaise + a.interestDuePaise);
        const due = l.dueDate ? ctx.late(l.dueDate) : null;
        const since = ctx.late(paid.find((p) => p.refId === l.id)?.businessDate ?? l.date ?? l.createdAt);
        const dueSoon = due !== null && due >= -7;
        if (!dueSoon && !(since >= 30 && a.interestDuePaise > 0n)) return [];
        return [
          one(l.id, due !== null && due > 0 ? 'NOW' : 'TODAY', `${l.vendorId} · ${rs(dueSoon ? owed : Number(a.interestDuePaise))}`, dueSoon ? `Lot ${l.loanNo} ${due! > 0 ? `${due} days past its date` : 'is due'}` : `Lot ${l.loanNo}: interest not paid for ${since} days`, '/repledge', {
            amountPaise: dueSoon ? owed : Number(a.interestDuePaise),
            days: due ?? since,
          }),
        ];
      });
    },
  },
  {
    id: 'surplus',
    label: 'Auction surplus to pay back',
    group: 'PAY',
    bossOnly: true,
    async run(ctx) {
      const rows = await db.surplusPayable.findMany({ where: { status: 'UNCLAIMED' }, include: { liquidation: true } });
      const customers = await db.customer.findMany({ where: { id: { in: rows.map((r) => r.customerId) } }, ...PERSON });
      return rows.map((r) => {
        const c = customers.find((x) => x.id === r.customerId);
        return one(r.id, 'TODAY', `${c?.name ?? 'Borrower'} · ${rs(Number(r.surplusPaise))}`, `Surplus of auction ${r.liquidation.liquidationNo}`, `/girvi?open=${r.liquidation.loanId}`, { ...person(c), amountPaise: Number(r.surplusPaise), days: ctx.late(r.createdAt) });
      });
    },
  },
  {
    id: 'hand-back',
    label: 'Paid girvi to hand back',
    group: 'GOODS',
    async run(ctx) {
      const rows = await db.girviLoan.findMany({ where: { status: 'REDEEMED', handoverState: { not: 'SETTLED' } }, include: { customer: PERSON } });
      return rows.map((l) => {
        const days = ctx.late(l.settledAt ?? l.date);
        return one(l.id, days > 7 ? 'NOW' : 'TODAY', `${l.customer.name} · ornaments of ${l.loanNo}`, l.handoverState === 'ACTIVE' ? 'Paid off, but no hand-back is recorded: check the packet' : `Paid off ${days} day(s) ago`, `/girvi?search=${l.loanNo}&open=${l.id}`, { ...person(l.customer), days });
      });
    },
  },
  {
    id: 'recall',
    label: 'Packet recall waiting',
    group: 'GOODS',
    async run(ctx) {
      const rows = await db.repledgeLink.findMany({ where: { recallStatus: { in: ['REQUESTED', 'REPAYING', 'IN_TRANSIT'] }, returnedOn: null, recallRequestedAt: { lt: new Date(Date.now() - DAY) } }, include: { loan: true } });
      return rows.map((r) => {
        const days = ctx.late(r.recallRequestedAt);
        return one(r.id, days > 2 ? 'NOW' : 'TODAY', `${r.loan.vendorId} · packet of lot ${r.loan.loanNo}`, `Asked back ${days} day(s) ago`, '/repledge?tab=waiting-queue', { days, next: nextStep(days, [2], ['Chase the vendor', 'Owner calls']) });
      });
    },
  },
  {
    id: 'jangad',
    label: 'Approval goods not returned',
    group: 'GOODS',
    async run(ctx) {
      const rows = await db.jangadVoucher.findMany({ where: { status: { in: ['OPEN', 'PARTIALLY_SETTLED', 'OVERDUE'] }, returnDeadline: { lt: ctx.date } }, include: { customer: PERSON } });
      return rows.map((j) => one(j.id, 'NOW', `${j.customer.name} · ${j.voucherNo}`, `Due back ${dmy(iso(j.returnDeadline))}`, '/inventory/jangad', { ...person(j.customer), days: ctx.late(j.returnDeadline) }));
    },
  },
  {
    id: 'memo',
    label: 'Memo goods to return',
    group: 'GOODS',
    async run(ctx) {
      const rows = await db.memoIn.findMany({ where: { status: 'OPEN', returnByDate: { lte: new Date(ctx.date.getTime() + 3 * DAY) } }, include: { lines: { where: { status: { in: ['RECEIVED', 'ON_HOLD'] } } } } });
      return rows
        .filter((m) => m.lines.length)
        .map((m) => one(m.id, ctx.late(m.returnByDate) > 0 ? 'NOW' : 'TODAY', `Memo ${m.shopMemoNo} · ${(m.lines.reduce((n, l) => n + l.netMg, 0) / 1000).toFixed(3)} g`, `Return by ${dmy(iso(m.returnByDate))}`, '/memo-in', { days: ctx.late(m.returnByDate) }));
    },
  },
  {
    id: 'karigar',
    label: 'Karigar work late',
    group: 'GOODS',
    async run(ctx) {
      const rows = await db.karigarJobCard.findMany({ where: { status: { in: ['ISSUED', 'IN_FABRICATION'] }, targetCompletionDate: { lt: ctx.date } }, include: { customOrder: true } });
      return rows.map((j) => one(j.id, 'TODAY', `${j.karigarVendorId} · ${j.customOrder.ornamentTitle}`, `Order ${j.customOrder.orderNo} was due ${dmy(iso(j.targetCompletionDate))}`, `/orders/custom?search=${j.customOrder.orderNo}`, { days: ctx.late(j.targetCompletionDate) }));
    },
  },
  {
    id: 'refinery',
    label: 'Metal long at the refinery',
    group: 'GOODS',
    async run(ctx) {
      const rows = await db.oldGoldItem.findMany({ where: { status: 'SENT_TO_REFINERY', voucher: { createdAt: { lt: new Date(Date.now() - 15 * DAY) } } } });
      if (!rows.length) return [];
      return [one('all', 'SOON', `${rows.length} piece(s) with the refinery over 15 days`, `${(rows.reduce((n, r) => n + r.netWeightMg, 0) / 1000).toFixed(3)} g net`, '/old-gold')];
    },
  },
  {
    id: 'tray',
    label: 'Tray or dabba weight differs',
    group: 'GOODS',
    async run(ctx) {
      const [counts, allow] = await Promise.all([db.trayCount.findMany({ orderBy: { createdAt: 'desc' }, distinct: ['trayId'], include: { tray: true } }), tolerances()]);
      return counts
        .filter((c) => c.status === 'COUNTED' && judge(c.scaleMg, c.expectedMg, allow[c.tray.metal as 'GOLD' | 'SILVER']).verdict !== 'MATCHES')
        .map((c) => {
          const grams = (c.scaleMg - c.expectedMg) / 1000;
          return one(c.id, Math.abs(grams) >= 1 ? 'NOW' : 'TODAY', `${c.tray.name} · ${Math.abs(grams).toFixed(3)} g ${grams < 0 ? 'short' : 'extra'}`, 'Weigh again, correct the record or approve', '/inventory/metal-command', { days: ctx.late(c.businessDate) });
        });
    },
  },
  {
    id: 'negative-stock',
    label: 'Stock below zero',
    group: 'GOODS',
    async run() {
      const rows = await db.inventoryItem.findMany({ where: { OR: [{ quantity: { lt: 0 } }, { grossWeightMg: { lt: 0 } }] } });
      return rows.map((i) => one(i.id, 'NOW', `${i.tagNo} ${i.name}`, 'Recorded quantity or weight is below zero', `/inventory/${i.id}`));
    },
  },
  {
    id: 'no-place',
    label: 'Pieces with no place',
    group: 'GOODS',
    async run() {
      const count = await db.inventoryItem.count({ where: { status: { in: IN_KEEPING }, placeId: null } });
      return count && (await db.storageLocation.count({ where: { active: true, code: { not: null } } })) ? [one('all', 'TIDY', `${count} piece(s) have no place recorded`, 'Open the To place list', '/places')] : [];
    },
  },
  {
    id: 'rate',
    label: 'Metal rate not set',
    group: 'SHOP',
    async run() {
      const rates = await getLiveDashboardRates();
      return rates.isToday ? [] : [one('today', 'TODAY', 'Set today’s metal rate', rates.rateDate ? `Using the rate of ${dmy(rates.rateDate)}` : 'No rate is recorded yet', '/dashboard')];
    },
  },
  {
    id: 'day',
    label: 'Day open and close',
    group: 'SHOP',
    async run(ctx) {
      const [row, unclosed] = await Promise.all([dayRow(ctx.today), unclosedDays(ctx.today)]);
      const out = unclosed.map((date) => one(date, 'NOW', `${dmy(date)} is not closed`, 'Close the day', '/daily-close'));
      if (!row) out.push(one(`open-${ctx.today}`, 'TODAY', 'Today is not opened', 'Count the drawer and open the day', '/daily-close'));
      return out;
    },
  },
  {
    id: 'books',
    label: 'Books do not balance',
    group: 'SHOP',
    bossOnly: true,
    async run() {
      const sums = await db.glLine.aggregate({ _sum: { debitPaise: true, creditPaise: true } });
      const gap = Number((sums._sum.debitPaise ?? 0n) - (sums._sum.creditPaise ?? 0n));
      return gap === 0 ? [] : [one('gl', 'NOW', `Books differ by ${rs(Math.abs(gap))}`, 'Debits and credits are not equal', '/accounting', { amountPaise: Math.abs(gap) })];
    },
  },
  {
    id: 'shop-details',
    label: 'Shop details missing',
    group: 'SHOP',
    async run(ctx) {
      const shop = shopInfoFrom(ctx.settings);
      return shop.address && shop.phone ? [] : [one('shop', 'TIDY', 'Add the shop’s address and phone', 'They are printed on every paper', '/settings')];
    },
  },
  {
    id: 'no-cost',
    label: 'Stock without cost',
    group: 'SHOP',
    bossOnly: true,
    async run() {
      const count = await db.inventoryItem.count({ where: { status: 'IN_STOCK', costPaise: null } });
      return count ? [one('all', 'TIDY', `${count} piece(s) in stock have no cost`, 'Profit on them cannot be worked out', '/inventory')] : [];
    },
  },
];

async function notes(keys: string[]) {
  const rows = await db.workNote.findMany({ where: { key: { in: keys } } });
  return new Map(rows.map((r) => [r.key, r]));
}

export interface ListedItem extends WorkItem {
  state: State;
  handler: string | null;
  note: string | null;
  outcome: string | null;
  lastContact: string | null;
  /** Past its time and nobody has done anything */
  stuck: boolean;
}

/** Every matter this login may see, most urgent first, with the rules that could not be read. */
export async function workList(boss: boolean) {
  const ctx = await context();
  const failed: string[] = [];
  const found = await Promise.all(
    WORK_RULES.filter((r) => boss || !r.bossOnly).map(async (rule) => {
      try {
        return (await rule.run(ctx)).map(({ id, ...item }) => ({ ...item, key: `${rule.id}:${id}`, rule: rule.id, label: rule.label, group: rule.group }) as WorkItem);
      } catch (error) {
        // A rule that cannot run is named, never silently left empty
        console.error(`Work rule ${rule.id} failed:`, error);
        failed.push(rule.label);
        return [];
      }
    }),
  );
  const items = found.flat();
  const saved = await notes(items.map((i) => i.key));
  const users = await db.user.findMany({ where: { id: { in: [...saved.values()].map((n) => n.handlerId).filter(Boolean) as string[] } }, select: { id: true, name: true } });

  const listed: ListedItem[] = items.map((item) => {
    const n = saved.get(item.key);
    const asNote: Note | undefined = n && {
      snoozeUntil: n.snoozeUntil ? iso(n.snoozeUntil) : null,
      snoozeRank: n.snoozeRank,
      dismissed: Boolean(n.dismissedAt),
      dismissedAmountPaise: n.dismissedAmountPaise === null ? null : Number(n.dismissedAmountPaise),
      promiseDate: n.promiseDate ? iso(n.promiseDate) : null,
    };
    const state = stateOf(item, asNote, ctx.today);
    const broken = state === 'open' && asNote?.promiseDate && asNote.promiseDate < ctx.today;
    return {
      ...item,
      why: broken ? `Promise of ${dmy(asNote!.promiseDate!)} not kept · ${item.why}` : item.why,
      state,
      handler: users.find((u) => u.id === n?.handlerId)?.name ?? null,
      note: n?.note ?? null,
      outcome: n?.outcome ?? null,
      lastContact: n?.lastContactAt ? iso(n.lastContactAt) : null,
      stuck: state === 'open' && item.days > 0 && rank(item.level) <= 1 && !n?.lastContactAt && !n?.handlerId,
    };
  });
  listed.sort((a, b) => rank(a.level) - rank(b.level) || b.amountPaise - a.amountPaise || b.days - a.days);
  return { items: listed, failed, today: ctx.today };
}

export const urgentCount = (items: ListedItem[]) => items.filter((i) => i.state === 'open' && LEVELS.indexOf(i.level) <= 1).length;
