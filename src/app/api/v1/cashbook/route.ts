// Implements: FR-CSH-01 | Screen: S-50 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §9
// The cash book: balances of every pot from all entries, and the period's lines a page at a time.
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { todayInIndia } from '@/domain/dates';
import { AWAITING, BANK, DRAWER, potBalances, potOf } from '@/domain/cash/balances';
import { EXPENSE_CATEGORIES, purposeByKey } from '@/domain/cash/purposes';
import { moneyRows } from '@/server/services/cashEntries';

export const dynamic = 'force-dynamic';

const FROM_RECORD: Record<string, { label: string; href: (ref: string) => string }> = {
  SALE: { label: 'Sale', href: (ref) => `/sales?search=${encodeURIComponent(ref)}` },
  CREDIT: { label: 'Udhari', href: () => '/credit' },
  GIRVI: { label: 'Girvi', href: () => '/girvi' },
  REPLEDGE: { label: 'Vendor girvi', href: () => '/repledge' },
  SUPPLIER: { label: 'Wholesaler', href: () => '/wholesalers' },
  OLD_GOLD: { label: 'Old metal', href: () => '/old-gold' },
  EXPENSE: { label: 'Stock', href: () => '/inventory' },
  OPENING: { label: 'Opening balance', href: () => '/settings/opening-balances' },
};

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const q = req.nextUrl.searchParams;
    const today = todayInIndia();
    const from = q.get('from') || q.get('startDate') || today;
    const to = q.get('to') || q.get('endDate') || today;
    const pot = q.get('pot') || '';
    const direction = q.get('direction') || '';
    const search = (q.get('search') || '').trim().toLowerCase();
    const page = Math.max(1, Number(q.get('page')) || 1);
    const limit = Math.min(200, Math.max(1, Number(q.get('limit')) || 50));

    const [rows, accounts, categories, inRange] = await Promise.all([
      moneyRows(db, to),
      db.fundAccount.findMany({ where: { type: 'BANK', active: true }, orderBy: { name: 'asc' } }),
      db.cashCategory.findMany({ where: { active: true }, orderBy: { name: 'asc' } }),
      db.payment.findMany({
        where: { businessDate: { gte: new Date(from), lte: new Date(to) }, mode: { not: 'CREDIT' } },
        orderBy: [{ businessDate: 'desc' }, { createdAt: 'desc' }],
      }),
    ]);

    // Names behind the lines that come from other records
    const refs = (type: string) => inRange.filter((p) => p.refType === type).map((p) => p.refId);
    const [sales, girvis, credits] = await Promise.all([
      db.sale.findMany({ where: { invoiceNo: { in: refs('SALE') } }, select: { invoiceNo: true, customer: { select: { name: true } } } }),
      db.girviLoan.findMany({ where: { OR: [{ id: { in: refs('GIRVI') } }, { loanNo: { in: refs('GIRVI') } }] }, select: { id: true, loanNo: true, customer: { select: { name: true } } } }),
      db.customerCredit.findMany({ where: { id: { in: refs('CREDIT') } }, select: { id: true, creditNo: true, customer: { select: { name: true } } } }),
    ]);
    const names = new Map<string, string>();
    for (const s of sales) names.set(s.invoiceNo, s.customer?.name ?? 'Walk-in');
    for (const g of girvis) { names.set(g.id, g.customer.name); names.set(g.loanNo, g.customer.name); }
    for (const c of credits) names.set(c.id, c.customer.name);
    const categoryName = new Map(categories.map((c) => [c.id, c.name]));
    const accountName = new Map(accounts.map((a) => [a.id, a.name]));
    const potLabel = (p: string) => (p === DRAWER ? 'Drawer' : p === AWAITING ? 'UPI and card to arrive' : p === BANK ? 'Bank' : accountName.get(p) ?? 'Bank');

    const byId = new Map(rows.map((r) => [r.id, r]));
    const reversed = new Set(rows.filter((r) => r.reversedOfId).map((r) => r.reversedOfId));

    const lines = inRange.map((p) => {
      const source = FROM_RECORD[p.refType];
      const own = p.refType === 'CASHBOOK' || p.refType === 'TRANSFER';
      const purpose = p.purpose ? purposeByKey(p.purpose) : undefined;
      const title =
        p.purpose === 'MOVE'
          ? 'Moved money'
          : purpose
            ? purpose.label
            : source
              ? `${source.label} ${p.refType === 'SALE' ? p.refId : ''}`.trim()
              : p.direction === 'IN'
                ? 'Money in'
                : 'Money out';
      const rowPot = byId.get(p.id) ? potOf(byId.get(p.id)!, byId) : DRAWER;
      return {
        id: p.id,
        date: p.businessDate.toISOString().slice(0, 10),
        time: p.createdAt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }),
        direction: p.direction,
        mode: p.chequeNo ? 'CHEQUE' : p.mode,
        amountPaise: p.amountPaise.toString(),
        title,
        party: p.party || names.get(p.refId) || '',
        note: p.note || '',
        category: p.categoryId ? categoryName.get(p.categoryId) ?? '' : '',
        utr: p.utr || '',
        chequeNo: p.chequeNo || '',
        pot: rowPot,
        potLabel: potLabel(rowPot),
        isReversal: Boolean(p.reversedOfId),
        wasReversed: reversed.has(p.id),
        canReverse: own && !p.reversedOfId && !reversed.has(p.id),
        link: own || !source ? null : source.href(p.refId),
      };
    });

    const matching = lines.filter(
      (l) =>
        (!pot || l.pot === pot) &&
        (!direction || l.direction === direction) &&
        (!search ||
          [l.title, l.party, l.note, l.category, l.utr, l.chequeNo, (Number(l.amountPaise) / 100).toString()]
            .join(' ')
            .toLowerCase()
            .includes(search)),
    );
    const total = (d: string) => matching.filter((l) => l.direction === d).reduce((n, l) => n + BigInt(l.amountPaise), 0n);

    const balances = potBalances(rows, from, to);
    const known = [DRAWER, BANK, ...accounts.map((a) => a.id), AWAITING];
    const pots = known
      .map((name) => balances.find((b) => b.pot === name) ?? { pot: name, openingPaise: 0n, inPaise: 0n, outPaise: 0n, closingPaise: 0n })
      // The unnamed bank pot is shown only when it holds something or no account is named
      .filter((b) => b.pot !== BANK || accounts.length === 0 || b.closingPaise !== 0n || b.inPaise + b.outPaise > 0n)
      .map((b) => ({
        pot: b.pot,
        label: potLabel(b.pot),
        openingPaise: b.openingPaise.toString(),
        inPaise: b.inPaise.toString(),
        outPaise: b.outPaise.toString(),
        closingPaise: b.closingPaise.toString(),
      }));

    return NextResponse.json({
      ok: true,
      data: {
        from,
        to,
        pots,
        accounts: accounts.map((a) => ({ id: a.id, name: a.name })),
        categories: [
          ...categories.filter((c) => c.direction !== 'IN').map((c) => ({ id: c.id, name: c.name })),
        ],
        defaultCategories: EXPENSE_CATEGORIES,
        lines: matching.slice((page - 1) * limit, page * limit),
        totals: { inPaise: total('IN').toString(), outPaise: total('OUT').toString(), count: matching.length },
        role: user.role,
      },
      pagination: { page, limit, total: matching.length, totalPages: Math.max(1, Math.ceil(matching.length / limit)) },
    });
  } catch (error) {
    console.error('Cashbook GET error:', error);
    return NextResponse.json({ ok: false, error: 'Could not load the cash book' }, { status: 500 });
  }
}
