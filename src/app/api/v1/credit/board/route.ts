// Implements: FR-CRD-09 | Screen: S-40 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §7.1
// Udhari three ways: what to collect now, one row per customer with standing, and receipts.
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { todayInIndia } from '@/domain/dates';
import { instalmentState, standingOf, type Standing } from '@/domain/credit/standing';
import { udhariDue } from '@/server/services/udhariDue';
import { customerFigures } from '@/server/services/customerFigures';
import { girviAccounts } from '@/server/services/girviAccount';
import { girviRatesAndLimit, heldValuePaise } from '@/server/services/girviPosition';

export const dynamic = 'force-dynamic';

const PAGE = 50;
const iso = (d: Date) => d.toISOString().slice(0, 10);

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    const q = req.nextUrl.searchParams;
    const tab = q.get('tab') ?? 'collect';
    const search = q.get('search')?.trim().toLowerCase() ?? '';
    const page = Math.max(1, Number(q.get('page')) || 1);
    const today = todayInIndia();
    const matches = (...fields: Array<string | null | undefined>) => !search || search.split(/\s+/).every((w) => fields.join(' ').toLowerCase().includes(w));
    const paged = <T>(rows: T[]) => ({ rows: rows.slice((page - 1) * PAGE, page * PAGE), page, total: rows.length, totalPages: Math.max(1, Math.ceil(rows.length / PAGE)) });

    if (tab === 'receipts') {
      const from = q.get('from') || iso(new Date(Date.parse(today) - 30 * 86_400_000));
      const rows = await db.creditPayment.findMany({ where: { paymentDate: { gte: new Date(from) } }, include: { credit: { include: { customer: true } } }, orderBy: [{ paymentDate: 'desc' }, { createdAt: 'desc' }] });
      const list = rows
        .map((p) => ({
          id: p.id,
          creditId: p.creditId,
          customerId: p.credit.customerId,
          receiptNo: p.receiptNo,
          date: iso(p.paymentDate),
          customer: p.credit.customer.name,
          creditNo: p.credit.creditNo,
          rupees: Number(p.amountPaise) / 100,
          mode: p.paymentMode as string,
          reversed: Boolean(p.reversedAt),
        }))
        .filter((r) => matches(r.customer, r.receiptNo, r.creditNo));
      return NextResponse.json({ ok: true, data: { ...paged(list), from, totalRupees: list.filter((r) => !r.reversed).reduce((n, r) => n + r.rupees, 0) } });
    }

    const credits = await db.customerCredit.findMany({ include: { customer: true, payments: true } });
    const open = credits.filter((c) => c.status === 'OPEN' || c.status === 'PARTIAL');
    const entries = open
      .map((c) => {
        const due = udhariDue(c, today);
        const promised = iso(c.promiseDate);
        const plan = c.instalmentPaise
          ? instalmentState({ eachPaise: Number(c.instalmentPaise), everyDays: c.instalmentEveryDays ?? 30, start: iso(c.instalmentStart ?? c.agreementDate) }, Number(c.principalPaise), Number(c.paidPrincipalPaise), today)
          : null;
        return {
          id: c.id,
          creditNo: c.creditNo,
          customerId: c.customerId,
          customer: c.customer.name,
          phone: c.customer.phone,
          locality: c.customer.locality ?? c.customer.city,
          rupees: Number(due.totalPaise) / 100,
          promiseDate: promised,
          daysLate: Math.round((Date.parse(today) - Date.parse(promised)) / 86_400_000),
          disputed: c.disputedNote,
          instalment: plan ? { each: Number(c.instalmentPaise) / 100, missed: plan.missed, next: plan.next } : null,
        };
      })
      .filter((e) => e.rupees > 0);

    if (tab === 'collect') {
      const week = iso(new Date(Date.parse(today) + 7 * 86_400_000));
      const locality = q.get('locality');
      const due = entries.filter((e) => !e.disputed && (e.promiseDate <= week || (e.instalment?.missed ?? 0) > 0));
      const list = due.filter((e) => (!locality || e.locality === locality) && matches(e.customer, e.phone, e.locality, e.creditNo)).sort((a, b) => b.daysLate - a.daysLate || b.rupees - a.rupees);
      return NextResponse.json({
        ok: true,
        data: {
          ...paged(list),
          localities: [...new Set(due.map((e) => e.locality).filter(Boolean))].sort(),
          totals: {
            late: list.filter((e) => e.daysLate > 0).reduce((n, e) => n + e.rupees, 0),
            today: list.filter((e) => e.daysLate === 0).reduce((n, e) => n + e.rupees, 0),
            week: list.filter((e) => e.daysLate < 0).reduce((n, e) => n + e.rupees, 0),
          },
        },
      });
    }

    // One row per customer, with a standing and its reasons
    const ids = [...new Set(entries.map((e) => e.customerId))];
    const [figures, loans, { rates }] = await Promise.all([
      customerFigures(ids),
      db.girviLoan.findMany({ where: { customerId: { in: ids }, status: { in: ['ACTIVE', 'PARTIAL', 'OVERDUE'] } }, include: { items: true } }),
      girviRatesAndLimit(),
    ]);
    const accounts = await girviAccounts(loans, new Date(today));
    const rows = ids.map((customerId) => {
      const mine = entries.filter((e) => e.customerId === customerId);
      const all = credits.filter((c) => c.customerId === customerId);
      const customer = all[0].customer;
      const settled = all.filter((c) => c.status === 'CLOSED' && c.payments.some((p) => !p.reversedAt));
      const onTime = settled.filter((c) => c.payments.filter((p) => !p.reversedAt).every((p) => iso(p.paymentDate) <= iso(c.promiseDate))).length;
      const theirs = loans.filter((l) => l.customerId === customerId);
      const girviDue = theirs.reduce((n, l) => n + Number(accounts.get(l.id)!.totalPayablePaise), 0);
      const value = theirs.reduce((n, l) => n + Number(heldValuePaise(l.items, rates)), 0);
      const owed = mine.reduce((n, e) => n + e.rupees, 0);
      const lastPaid = all.flatMap((c) => c.payments.filter((p) => !p.reversedAt).map((p) => iso(p.paymentDate))).sort().reverse()[0] ?? null;
      const standing = standingOf({
        maxDaysLate: Math.max(0, ...mine.map((e) => e.daysLate)),
        underWater: value > 0 && girviDue >= value,
        onTimePct: settled.length ? Math.round((onTime / settled.length) * 100) : null,
        owedPaise: Math.round((figures.get(customerId)?.dueRupees ?? owed) * 100),
        creditLimitPaise: Number(customer.creditLimitPaise),
        override: customer.standingOverride as Standing | null,
      });
      return {
        customerId,
        customer: customer.name,
        phone: customer.phone,
        locality: customer.locality ?? customer.city,
        rupees: owed,
        entries: mine.length,
        oldest: mine.map((e) => e.promiseDate).sort()[0],
        lastPaid,
        girviDueRupees: girviDue / 100,
        girviValueRupees: value / 100,
        ...standing,
      };
    });
    const wanted = q.get('standing');
    const list = rows.filter((r) => (!wanted || r.standing === wanted) && matches(r.customer, r.phone, r.locality)).sort((a, b) => b.rupees - a.rupees);
    return NextResponse.json({ ok: true, data: { ...paged(list), totalRupees: list.reduce((n, r) => n + r.rupees, 0) } });
  } catch (error) {
    console.error('Udhari board error:', error);
    return NextResponse.json({ ok: false, error: 'Could not load the list' }, { status: 500 });
  }
}
