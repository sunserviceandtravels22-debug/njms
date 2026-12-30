// Implements: FR-GIR-13 | Screen: S-50 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §3
// The girvi lists: by customer, by ticket, by ornament and by money. Filtered, sorted,
// totalled and paged here, over every record.
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { todayInIndia } from '@/domain/dates';
import { leverage } from '@/domain/girvi/leverage';
import { girviAccounts } from '@/server/services/girviAccount';
import { girviRatesAndLimit, heldValuePaise } from '@/server/services/girviPosition';
import { udhariDue } from '@/server/services/udhariDue';
import { placeTree } from '@/server/services/places';
import { address } from '@/domain/places/places';
import { parseQuery } from '@/domain/search/query';

export const dynamic = 'force-dynamic';

const PAGE = 50;
const OPEN = ['ACTIVE', 'PARTIAL', 'OVERDUE'];
const iso = (d: Date) => d.toISOString().slice(0, 10);
const late = (due: Date | null, today: string) => (due ? Math.round((Date.parse(today) - Date.parse(iso(due))) / 86_400_000) : null);
const sum = <T>(rows: T[], f: (r: T) => number) => rows.reduce((n, r) => n + f(r), 0);

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    const q = req.nextUrl.searchParams;
    const tab = q.get('tab') ?? 'tickets';
    const today = todayInIndia();
    const page = Math.max(1, Number(q.get('page')) || 1);
    const search = q.get('search')?.trim() ?? '';
    const query = search ? parseQuery(search) : null;
    const matches = (...fields: Array<string | null | undefined>) => {
      if (!query) return true;
      const text = fields.filter(Boolean).join(' ').toLowerCase();
      return query.words.every((w) => text.includes(w.toLowerCase()));
    };
    const paged = <T>(rows: T[]) => ({ rows: rows.slice((page - 1) * PAGE, page * PAGE), page, total: rows.length, totalPages: Math.max(1, Math.ceil(rows.length / PAGE)) });

    if (tab === 'money') {
      const from = q.get('from') || iso(new Date(Date.parse(today) - 30 * 86_400_000));
      const to = q.get('to') || today;
      const rows = await db.payment.findMany({ where: { refType: 'GIRVI', businessDate: { gte: new Date(from), lte: new Date(to) } }, orderBy: [{ businessDate: 'desc' }, { createdAt: 'desc' }] });
      const loans = await db.girviLoan.findMany({ where: { loanNo: { in: [...new Set(rows.map((r) => r.refId))] } }, select: { id: true, loanNo: true, customer: { select: { name: true, phone: true } } } });
      const byNo = new Map(loans.map((l) => [l.loanNo, l]));
      const lines = rows
        .map((r) => ({
          id: r.id,
          loanId: byNo.get(r.refId)?.id ?? null,
          date: iso(r.businessDate),
          loanNo: r.refId,
          customer: byNo.get(r.refId)?.customer.name ?? '',
          what: (r.flowKind ?? '').replace(/GIRVI_|_/g, ' ').trim().toLowerCase(),
          mode: r.mode,
          direction: r.direction,
          rupees: Number(r.amountPaise) / 100,
          note: r.note,
        }))
        .filter((l) => matches(l.customer, l.loanNo, l.note));
      // Set-off lines move no money, so they are left out of the totals
      const money = lines.filter((l) => l.mode !== 'CREDIT');
      return NextResponse.json({ ok: true, data: { ...paged(lines), from, to, totals: { in: sum(money.filter((l) => l.direction === 'IN'), (l) => l.rupees), out: sum(money.filter((l) => l.direction === 'OUT'), (l) => l.rupees) } } });
    }

    const [loans, { rates, limitPct }, holds] = await Promise.all([
      db.girviLoan.findMany({ include: { items: true, customer: true }, orderBy: { date: 'desc' } }),
      girviRatesAndLimit(),
      db.repledgeLink.findMany({ where: { returnedOn: null, loan: { status: { not: 'CLOSED' } } }, include: { loan: { select: { loanNo: true } } } }),
    ]);
    const vendorOf = new Map(holds.map((h) => [h.girviId, h.loan.loanNo]));
    const openLoans = loans.filter((l) => OPEN.includes(l.status));
    const accounts = await girviAccounts(openLoans, new Date(today));

    if (tab === 'ornaments') {
      const tree = await placeTree(db);
      const rows = loans
        .filter((l) => l.status !== 'FORFEITED' && l.handoverState !== 'SETTLED')
        .flatMap((l) =>
          l.items
            .filter((i) => !i.isReleased)
            .map((i) => ({
              id: i.id,
              loanId: l.id,
              loanNo: l.loanNo,
              customer: l.customer.name,
              name: i.ornamentType,
              metal: i.metal as string,
              purity: i.purity,
              grossGrams: i.grossWeightMg / 1000,
              netGrams: i.netWeightMg / 1000,
              place: vendorOf.has(l.id) ? `With vendor (${vendorOf.get(l.id)})` : i.locationId && tree.has(i.locationId) ? address(tree, i.locationId) : 'No place recorded',
              seal: l.notes?.match(/Seal: ([^|\]]+)/)?.[1]?.trim() ?? '',
            })),
        )
        .filter((r) => (!q.get('metal') || r.metal === q.get('metal')) && matches(r.customer, r.loanNo, r.name, r.place, r.seal));
      return NextResponse.json({ ok: true, data: { ...paged(rows), totals: { pieces: rows.length, grossGrams: sum(rows, (r) => r.grossGrams) } } });
    }

    const tickets = loans.map((l) => {
      const account = accounts.get(l.id);
      const open = OPEN.includes(l.status);
      const position = leverage({ valuePaise: heldValuePaise(l.items, rates), principalPaise: account?.principalOpenPaise ?? 0n, interestPaise: account?.interestDuePaise ?? 0n, limitPct });
      const days = open ? late(l.dueDate, today) : null;
      return {
        id: l.id,
        loanNo: l.loanNo,
        customerId: l.customerId,
        customer: l.customer.name,
        phone: l.customer.phone,
        locality: l.customer.locality ?? l.customer.city,
        status: l.status as string,
        open,
        date: iso(l.date),
        dueDate: l.dueDate ? iso(l.dueDate) : null,
        daysLate: days,
        principal: open ? Number(account!.principalOpenPaise) / 100 : 0,
        interest: open ? Number(account!.interestDuePaise) / 100 : 0,
        due: open ? Number(account!.totalPayablePaise) / 100 : 0,
        value: Number(position.valuePaise) / 100,
        leveragePct: open ? position.leveragePct : null,
        band: open ? position.band : 'UNKNOWN',
        room: open ? Number(position.roomPaise) / 100 : 0,
        rate: Number(l.interestRatePerMonthPct),
        grams: sum(l.items.filter((i) => !i.isReleased), (i) => i.grossWeightMg) / 1000,
        metals: [...new Set(l.items.map((i) => i.metal as string))],
        items: l.items.map((i) => i.ornamentType).join(', '),
        vendor: vendorOf.get(l.id) ?? null,
      };
    });

    const udhari = await db.customerCredit.findMany({ where: { status: { in: ['OPEN', 'PARTIAL'] } }, include: { payments: true } });
    const udhariBy = new Map<string, number>();
    for (const c of udhari) udhariBy.set(c.customerId, (udhariBy.get(c.customerId) ?? 0) + Number(udhariDue(c, today).totalPaise) / 100);

    const status = q.get('status') || 'OPEN';
    const band = q.get('band');
    const metal = q.get('metal');
    const filtered = tickets.filter(
      (t) =>
        (status === 'ALL' || (status === 'OPEN' ? t.open : status === 'OVERDUE' ? t.open && (t.daysLate ?? 0) > 0 : t.status === status)) &&
        (!band || t.band === band) &&
        (!metal || t.metals.includes(metal)) &&
        (!q.get('vendor') || Boolean(t.vendor)) &&
        (!q.get('udhari') || udhariBy.has(t.customerId)) &&
        (!q.get('dueBefore') || (t.dueDate !== null && t.dueDate <= q.get('dueBefore')!)) &&
        (!q.get('minDue') || t.due >= Number(q.get('minDue'))) &&
        matches(t.customer, t.phone, t.loanNo, t.locality, t.items),
    );

    const sort = q.get('sort') || (tab === 'customers' ? 'due' : 'newest');
    const by: Record<string, (a: any, b: any) => number> = {
      due: (a, b) => b.due - a.due,
      leverage: (a, b) => (b.leveragePct ?? -1) - (a.leveragePct ?? -1),
      late: (a, b) => (b.daysLate ?? -1e9) - (a.daysLate ?? -1e9),
      newest: (a, b) => b.date.localeCompare(a.date),
      name: (a, b) => a.customer.localeCompare(b.customer),
    };
    const order = by[sort] ?? by.newest;

    if (tab === 'customers') {
      const people = new Map<string, typeof filtered>();
      for (const t of filtered) people.set(t.customerId, [...(people.get(t.customerId) ?? []), t]);
      const rows = [...people.entries()].map(([customerId, theirs]) => {
        const owedUdhari = udhariBy.get(customerId) ?? 0;
        const due = sum(theirs, (t) => t.due) + owedUdhari;
        const value = sum(theirs.filter((t) => t.open), (t) => t.value);
        // Combined figure: totals divided, never an average of percentages
        const combined = leverage({ valuePaise: BigInt(Math.round(value * 100)), principalPaise: BigInt(Math.round(due * 100)), interestPaise: 0n, limitPct });
        const dates = theirs.filter((t) => t.open && t.dueDate).map((t) => t.dueDate!).sort();
        return {
          id: customerId,
          customerId,
          customer: theirs[0].customer,
          phone: theirs[0].phone,
          locality: theirs[0].locality,
          tickets: theirs.length,
          due,
          udhari: owedUdhari,
          value,
          leveragePct: combined.leveragePct,
          band: combined.band,
          room: Number(combined.roomPaise) / 100,
          dueDate: dates[0] ?? null,
          daysLate: Math.max(...theirs.map((t) => t.daysLate ?? -1e9)),
          date: theirs.map((t) => t.date).sort().reverse()[0],
          flags: [theirs.some((t) => (t.daysLate ?? 0) > 0) && 'past due', theirs.some((t) => t.vendor) && 'with vendor', owedUdhari > 0 && 'udhari'].filter(Boolean) as string[],
        };
      });
      rows.sort(order);
      return NextResponse.json({ ok: true, data: { ...paged(rows), limitPct, totals: { customers: rows.length, due: sum(rows, (r) => r.due), value: sum(rows, (r) => r.value) } } });
    }

    filtered.sort(order);
    return NextResponse.json({
      ok: true,
      data: { ...paged(filtered), limitPct, totals: { tickets: filtered.length, principal: sum(filtered, (t) => t.principal), interest: sum(filtered, (t) => t.interest), due: sum(filtered, (t) => t.due), value: sum(filtered.filter((t) => t.open), (t) => t.value) } },
    });
  } catch (error) {
    console.error('Girvi board error:', error);
    return NextResponse.json({ ok: false, error: 'Could not load the list' }, { status: 500 });
  }
}
