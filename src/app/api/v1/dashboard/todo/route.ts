// Implements: FR-HOM-02 | Screen: S-02 | Doc: docs/plans/2026-12-29-part6-dashboard.md §3.2, §3.4
// What needs doing today, gathered from every module, and what is owed each way.
import { NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { paiseToRupees } from '@/domain/money';
import { addDays, todayInIndia } from '@/domain/dates';
import { girviAccounts } from '@/server/services/girviAccount';
import { udhariDue } from '@/server/services/udhariDue';
import { vendorAccounts } from '@/server/services/vendorInterest';
import { balances, billLines } from '@/server/services/wholesaler';
import { cashInHandPaise } from '@/server/services/dayClose';

export const dynamic = 'force-dynamic';

interface Todo {
  key: string;
  urgency: 1 | 2 | 3; // 1 is late, 2 is today, 3 is soon or tidying
  title: string;
  detail: string;
  href: string;
  action: string;
  phone?: string;
}

const day = (d: Date) => d.toISOString().slice(0, 10);
const money = (p: bigint) => `₹${paiseToRupees(p).toLocaleString('en-IN')}`;
const lateBy = (due: string, today: string) => Math.floor((Date.parse(today) - Date.parse(due)) / 86_400_000);
const when = (due: string, today: string) => {
  const n = lateBy(due, today);
  return n > 0 ? `${n} day(s) late` : n === 0 ? 'today' : `in ${-n} day(s)`;
};
const urgency = (due: string, today: string): 1 | 2 | 3 => (due < today ? 1 : due === today ? 2 : 3);

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  try {
    const today = todayInIndia();
    const soon = new Date(addDays(today, 3));
    const manager = user.role !== 'STAFF';

    const [credits, loans, orders, jangad, memos, vendorLoans, noHuid, rate, backup, wholesalers, owed] = await Promise.all([
      db.customerCredit.findMany({ where: { status: { in: ['OPEN', 'PARTIAL', 'OVERDUE'] } }, include: { payments: true, customer: true } }),
      db.girviLoan.findMany({ where: { status: { in: ['ACTIVE', 'PARTIAL', 'OVERDUE'] } }, include: { items: true, customer: true } }),
      db.customOrder.findMany({ where: { status: { notIn: ['DELIVERED', 'CANCELLED'] }, customerPromiseDate: { lte: soon } }, include: { customer: true } }),
      db.jangadVoucher.findMany({ where: { status: { in: ['OPEN', 'PARTIALLY_SETTLED', 'OVERDUE'] }, returnDeadline: { lte: soon } }, include: { customer: true } }),
      db.memoIn.findMany({ where: { status: { not: 'CLOSED' }, returnByDate: { lte: soon } } }),
      db.repledgeLoan.findMany({ where: { status: { in: ['ACTIVE', 'PARTIAL'] } } }),
      db.inventoryItem.count({ where: { status: 'IN_STOCK', metal: 'GOLD', huid: null } }),
      db.dailyRate.findFirst({ where: { date: new Date(today) } }),
      db.backupAuditLog.findFirst({ where: { backupType: 'FULL_EXPORT' }, orderBy: { createdAt: 'desc' } }),
      db.tradePartner.findMany({ where: { partnerType: 'WHOLESALER' }, select: { id: true, name: true } }),
      balances(db),
    ]);

    const todo: Todo[] = [];
    const add = (t: Todo) => todo.push(t);

    if (!rate) add({ key: 'rate', urgency: 1, title: 'Today’s metal rate is not set', detail: 'Bills use the last saved rate', href: '/dashboard?rate=1', action: 'Set rate' });

    let udhariPaise = 0n;
    for (const c of credits) {
      const due = udhariDue(c, today);
      udhariPaise += due.totalPaise;
      const promised = day(c.promiseDate);
      if (promised > today) continue;
      add({ key: `u-${c.id}`, urgency: urgency(promised, today), title: `${c.customer.name}: udhari ${money(due.totalPaise)}`, detail: when(promised, today), href: `/customers/${c.customerId}#UDHARI`, action: 'Open', phone: c.customer.phone });
    }

    const accounts = await girviAccounts(loans, new Date(today));
    let girviPaise = 0n;
    for (const l of loans) {
      const total = accounts.get(l.id)!.totalPayablePaise;
      girviPaise += total;
      if (!l.dueDate || day(l.dueDate) > addDays(today, 3)) continue;
      add({ key: `g-${l.id}`, urgency: urgency(day(l.dueDate), today), title: `Girvi ${l.loanNo}: ${l.customer.name}`, detail: `${money(total)} · due ${when(day(l.dueDate), today)}`, href: `/customers/${l.customerId}#GIRVI`, action: 'Open', phone: l.customer.phone });
    }

    for (const o of orders) {
      add({ key: `o-${o.id}`, urgency: urgency(day(o.customerPromiseDate), today), title: `Order ${o.orderNo}: ${o.ornamentTitle}`, detail: `${o.customer.name} · promised ${when(day(o.customerPromiseDate), today)} · ${o.status.toLowerCase().replace(/_/g, ' ')}`, href: '/orders/custom', action: 'Open', phone: o.customer.phone });
    }
    for (const j of jangad) {
      add({ key: `j-${j.id}`, urgency: urgency(day(j.returnDeadline), today), title: `Jangad ${j.voucherNo}: ${j.customer.name}`, detail: `return ${when(day(j.returnDeadline), today)}`, href: '/inventory/jangad', action: 'Settle', phone: j.customer.phone });
    }

    let financierPaise = 0n;
    if (manager) {
      const vendor = await vendorAccounts(db, vendorLoans, today);
      for (const v of vendorLoans) {
        const total = vendor.get(v.id)!.totalPayablePaise;
        financierPaise += total;
        if (!v.dueDate || day(v.dueDate) > addDays(today, 7)) continue;
        add({ key: `v-${v.id}`, urgency: urgency(day(v.dueDate), today), title: `Packet ${v.loanNo} is due to the financier`, detail: `${money(total)} · ${when(day(v.dueDate), today)}`, href: '/repledge', action: 'Open' });
      }
      for (const m of memos) {
        add({ key: `m-${m.id}`, urgency: urgency(day(m.returnByDate), today), title: `Memo goods ${m.shopMemoNo}`, detail: `decide or return ${when(day(m.returnByDate), today)}`, href: `/memo-in/${m.id}`, action: 'Decide' });
      }
      for (const w of wholesalers) {
        const uncovered = (await billLines(db, w.id)).flatMap((b) => b.lines).reduce((n, l) => n + l.uncoveredMg, 0);
        if (uncovered > 0) {
          add({ key: `w-${w.id}`, urgency: 2, title: `Sold, not yet covered: ${(uncovered / 1000).toFixed(3)} g`, detail: w.name, href: `/wholesalers/${w.id}`, action: 'Cover' });
        }
      }
    }

    if (noHuid > 0) add({ key: 'huid', urgency: 3, title: `${noHuid} gold item(s) have no HUID`, detail: 'Stock', href: '/inventory', action: 'Fix' });
    if (manager && (!backup || Date.now() - backup.createdAt.getTime() > 7 * 86_400_000)) {
      add({ key: 'backup', urgency: 2, title: 'Download a backup', detail: backup ? 'the last one is over a week old' : 'none has been taken', href: '/settings/backup', action: 'Back up' });
    }
    todo.sort((a, b) => a.urgency - b.urgency);

    let position = null;
    if (manager) {
      const [cash, advances] = await Promise.all([
        cashInHandPaise(db, today),
        db.glLine.aggregate({ where: { account: { code: '2007' } }, _sum: { creditPaise: true, debitPaise: true } }),
      ]);
      const wholesaleRupees = [...owed.values()].reduce((n, b) => n + b.paise, 0n);
      position = {
        owedToYou: [
          { label: 'Udhari with interest', rupees: paiseToRupees(udhariPaise), href: '/credit' },
          { label: 'Girvi with interest', rupees: paiseToRupees(girviPaise), href: '/girvi' },
        ],
        youOwe: [
          { label: 'Wholesalers', rupees: paiseToRupees(wholesaleRupees), href: '/wholesalers' },
          { label: 'Financiers with interest', rupees: paiseToRupees(financierPaise), href: '/repledge' },
          { label: 'Customer advances', rupees: paiseToRupees((advances._sum.creditPaise ?? 0n) - (advances._sum.debitPaise ?? 0n)), href: '/customers' },
        ],
        wholesaleGoldGrams: [...owed.values()].reduce((n, b) => n + b.goldMg, 0) / 1000,
        wholesaleSilverGrams: [...owed.values()].reduce((n, b) => n + b.silverMg, 0) / 1000,
        cashInHandRupees: paiseToRupees(cash),
      };
    }

    return NextResponse.json({ ok: true, data: { todo, position } });
  } catch (error) {
    console.error('Dashboard to-do error:', error);
    return NextResponse.json({ ok: false, error: 'Failed to build the list for today' }, { status: 500 });
  }
}
