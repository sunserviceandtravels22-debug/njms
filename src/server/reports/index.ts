// Implements: FR-REP-01 | Screen: S-80 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §10
// Every report reads the ledgers and documents. None of them writes anything.
import { todayInIndia } from '@/domain/dates';
import { db } from '@/server/db';
import { paiseToRupees } from '@/domain/money';
import { ageBucket, groupRows, type Column, type Row } from '@/domain/reports/summary';
import { girviAccounts } from '@/server/services/girviAccount';
import { getLiveDashboardRates } from '@/server/services/dailyRates';

export interface Range {
  from: Date;
  to: Date;
}
export interface ReportResult {
  columns: Column[];
  rows: Row[];
  chart?: { x: string; y: string };
  note?: string;
}
interface Report {
  id: string;
  group: string;
  title: string;
  dated: boolean;
  run: (range: Range) => Promise<ReportResult>;
}

const day = (d: Date) => d.toISOString().slice(0, 10);
const rs = (p: bigint) => paiseToRupees(p);
const g = (mg: number) => mg / 1000;
const text = (key: string, label: string): Column => ({ key, label, type: 'text' });
const date = (key: string, label: string): Column => ({ key, label, type: 'date' });
const money = (key: string, label: string, total = true): Column => ({ key, label, type: 'money', total });
const grams = (key: string, label: string): Column => ({ key, label, type: 'grams', total: true });
const count = (key: string, label: string): Column => ({ key, label, type: 'number', total: true });

const soldSales = ({ from, to }: Range) =>
  db.sale.findMany({
    where: { date: { gte: from, lte: to }, status: { not: 'CANCELLED' } },
    include: { items: true, customer: { select: { name: true } } },
    orderBy: { date: 'asc' },
  });

/** Bill lines still sold (returned lines are marked on the bill). */
const soldLines = async (range: Range) => {
  const sales = await soldSales(range);
  const ids = sales.flatMap((s) => s.items.map((i) => i.inventoryItemId)).filter(Boolean) as string[];
  const items = await db.inventoryItem.findMany({ where: { id: { in: ids } }, select: { id: true, category: true } });
  const category = new Map(items.map((i) => [i.id, i.category]));
  return sales.flatMap((s) =>
    s.items
      .filter((i) => !i.name.includes('[RETURNED'))
      .map((i) => ({
        date: day(s.date),
        bill: s.invoiceNo,
        category: (i.inventoryItemId && category.get(i.inventoryItemId)) || i.name,
        purity: `${i.metal === 'GOLD' ? 'Gold' : 'Silver'} ${i.purityPpt}`,
        pieces: i.piecesSold,
        netGrams: g(i.netWeightMg),
        amount: rs(i.totalPaise),
      })),
  );
};

const openGirvi = async () => {
  const loans = await db.girviLoan.findMany({
    where: { status: { in: ['ACTIVE', 'PARTIAL', 'OVERDUE'] } },
    include: { customer: { select: { id: true, name: true, phone: true } }, items: true },
    orderBy: { date: 'asc' },
  });
  return { loans, accounts: await girviAccounts(loans, new Date(todayInIndia())) };
};

const openCredits = () =>
  db.customerCredit.findMany({
    where: { status: { in: ['OPEN', 'PARTIAL', 'OVERDUE'] }, outstandingPrincipalPaise: { gt: 0 } },
    include: { customer: { select: { id: true, name: true, phone: true } } },
    orderBy: { promiseDate: 'asc' },
  });

const payments = ({ from, to }: Range) =>
  db.payment.findMany({ where: { businessDate: { gte: from, lte: to } }, orderBy: [{ businessDate: 'asc' }, { createdAt: 'asc' }] });

const accountTotals = async (where: object) => {
  const lines = await db.glLine.findMany({ where: { journal: where }, include: { account: true } });
  const totals = new Map<string, { code: string; name: string; type: string; debit: bigint; credit: bigint }>();
  for (const l of lines) {
    const t = totals.get(l.account.code) ?? { code: l.account.code, name: l.account.name, type: String(l.account.type), debit: 0n, credit: 0n };
    t.debit += l.debitPaise;
    t.credit += l.creditPaise;
    totals.set(l.account.code, t);
  }
  return [...totals.values()].sort((a, b) => a.code.localeCompare(b.code));
};

export const REPORTS: Report[] = [
  {
    id: 'sales-register', group: 'Sales', title: 'Sales register', dated: true,
    run: async (range) => ({
      columns: [date('date', 'Date'), text('bill', 'Bill'), text('customer', 'Customer'), money('taxable', 'Taxable'), money('gst', 'GST'), money('total', 'Total'), money('udhari', 'On udhari')],
      rows: (await soldSales(range)).map((s) => ({
        date: day(s.date), bill: s.invoiceNo, customer: s.customer?.name ?? 'Walk-in', taxable: rs(s.taxablePaise),
        gst: rs(s.gstPaise), total: rs(s.totalPaise), udhari: rs(s.promissoryCreditPaise), href: `/sales?search=${s.invoiceNo}`,
      })),
    }),
  },
  {
    id: 'sales-category', group: 'Sales', title: 'Sales by category and purity', dated: true,
    run: async (range) => {
      const lines = (await soldLines(range)).map((l) => ({ ...l, name: `${l.category} · ${l.purity}` }));
      return {
        columns: [text('name', 'Category'), count('pieces', 'Pieces'), grams('netGrams', 'Net g'), money('amount', 'Amount')],
        rows: groupRows(lines, 'name', ['pieces', 'netGrams', 'amount']),
        chart: { x: 'name', y: 'amount' },
      };
    },
  },
  {
    id: 'sales-daily', group: 'Sales', title: 'Sales day by day', dated: true,
    run: async (range) => {
      const rows = (await soldSales(range)).map((s) => ({ date: day(s.date), taxable: rs(s.taxablePaise), total: rs(s.totalPaise) }));
      return {
        columns: [date('date', 'Date'), count('count', 'Bills'), money('taxable', 'Turnover (without GST)'), money('total', 'Billed')],
        rows: groupRows(rows, 'date', ['taxable', 'total']),
        chart: { x: 'date', y: 'total' },
      };
    },
  },
  {
    id: 'turnover', group: 'Sales', title: 'Turnover and interest income', dated: true,
    note: undefined,
    run: async ({ from, to }) => {
      const t = await accountTotals({ journalDate: { gte: from, lte: to } });
      const income = t.filter((a) => a.type === 'INCOME').map((a) => ({ name: a.name, amount: rs(a.credit - a.debit) }));
      return {
        columns: [text('name', 'Income'), money('amount', 'Amount')],
        rows: income,
        chart: { x: 'name', y: 'amount' },
        note: 'Girvi principal, udhari given, vendor loans, advances and unsold memo goods are not turnover.',
      };
    },
  } as Report,
  {
    id: 'gst-summary', group: 'Sales', title: 'GST on sales', dated: true,
    run: async (range) => ({
      columns: [date('date', 'Date'), text('bill', 'Bill'), money('taxable', 'Taxable'), money('cgst', 'CGST'), money('sgst', 'SGST'), money('igst', 'IGST')],
      rows: (await soldSales(range))
        .filter((s) => s.gstPaise > 0n)
        .map((s) => ({ date: day(s.date), bill: s.invoiceNo, taxable: rs(s.taxablePaise), cgst: rs(s.cgstPaise), sgst: rs(s.sgstPaise), igst: rs(s.igstPaise) })),
    }),
  },
  {
    id: 'cancelled', group: 'Control', title: 'Cancelled and returned bills', dated: true,
    run: async ({ from, to }) => ({
      columns: [date('date', 'Bill date'), text('bill', 'Bill'), text('status', 'Status'), money('total', 'Total')],
      rows: (await db.sale.findMany({ where: { date: { gte: from, lte: to }, status: { not: 'COMPLETED' } }, orderBy: { date: 'asc' } })).map((s) => ({
        date: day(s.date), bill: s.invoiceNo, status: s.status.replace('_', ' '), total: rs(s.totalPaise),
      })),
    }),
  },
  {
    id: 'stock-position', group: 'Stock', title: 'Stock in hand (from the movement ledger)', dated: false,
    run: async () => {
      const sums = await db.stockMovement.groupBy({ by: ['ownership', 'metal', 'purityPpt', 'category'], _sum: { pieces: true, grossMg: true, netMg: true, fineMg: true } });
      return {
        columns: [text('category', 'Category'), text('purity', 'Metal and purity'), text('owner', 'Owned / memo'), count('pieces', 'Pieces'), grams('gross', 'Gross g'), grams('net', 'Net g'), grams('fine', 'Fine g')],
        rows: sums
          .filter((s) => s._sum.pieces || s._sum.netMg)
          .map((s) => ({
            category: s.category, purity: `${s.metal === 'GOLD' ? 'Gold' : 'Silver'} ${s.purityPpt}`, owner: s.ownership === 'MEMO_IN' ? 'Memo (not ours)' : 'Owned',
            pieces: s._sum.pieces ?? 0, gross: g(s._sum.grossMg ?? 0), net: g(s._sum.netMg ?? 0), fine: g(s._sum.fineMg ?? 0),
          }))
          .sort((a, b) => a.category.localeCompare(b.category)),
      };
    },
  },
  {
    id: 'stock-movement', group: 'Stock', title: 'Stock movements', dated: true,
    run: async ({ from, to }) => ({
      columns: [date('date', 'Date'), text('tag', 'Tag'), text('name', 'Item'), text('type', 'What happened'), count('pieces', 'Pieces'), grams('net', 'Net g'), text('reason', 'Note')],
      rows: (await db.stockMovement.findMany({ where: { businessDate: { gte: from, lte: to } }, orderBy: { createdAt: 'asc' }, take: 5000 })).map((m) => ({
        date: day(m.businessDate), tag: m.tagNo, name: m.name, type: m.type.replace(/_/g, ' '), pieces: m.pieces, net: g(m.netMg), reason: m.reason ?? '',
      })),
    }),
  },
  {
    id: 'stock-ageing', group: 'Stock', title: 'Old stock', dated: false,
    run: async () => {
      const items = await db.inventoryItem.findMany({ where: { status: 'IN_STOCK' }, orderBy: { createdAt: 'asc' } });
      return {
        columns: [text('tag', 'Tag'), text('name', 'Item'), date('since', 'In stock since'), { key: 'days', label: 'Days', type: 'number' }, text('bucket', 'Age'), grams('net', 'Net g')],
        rows: items.map((i) => {
          const days = Math.floor((Date.now() - i.createdAt.getTime()) / 86_400_000);
          return { tag: i.tagNo, name: i.name, since: day(i.createdAt), days, bucket: ageBucket(days), net: g(i.netWeightMg) };
        }),
      };
    },
  },
  {
    id: 'stock-check', group: 'Control', title: 'Stock ledger self-check', dated: false,
    run: async () => {
      const { onHand } = await import('@/domain/inventory/stockState');
      const [items, sums] = await Promise.all([
        db.inventoryItem.findMany(),
        db.stockMovement.groupBy({ by: ['itemId'], _sum: { pieces: true, netMg: true } }),
      ]);
      const ledger = new Map(sums.map((s) => [s.itemId, s._sum]));
      const rows = items
        .map((i) => {
          const now = onHand(i);
          const held = ledger.get(i.id);
          return { tag: i.tagNo, name: i.name, itemPieces: now.pieces, ledgerPieces: held?.pieces ?? 0, itemNet: g(now.netMg), ledgerNet: g(held?.netMg ?? 0) };
        })
        .filter((r) => r.itemPieces !== r.ledgerPieces || r.itemNet !== r.ledgerNet);
      return {
        columns: [text('tag', 'Tag'), text('name', 'Item'), count('itemPieces', 'Item pieces'), count('ledgerPieces', 'Ledger pieces'), grams('itemNet', 'Item g'), grams('ledgerNet', 'Ledger g')],
        rows,
        note: rows.length ? 'These items differ from the ledger. Open the item and save it to record the difference.' : 'Every item matches the ledger.',
      };
    },
  },
  {
    id: 'old-metal', group: 'Old metal', title: 'Old metal bought', dated: true,
    run: async ({ from, to }) => ({
      columns: [date('date', 'Date'), text('voucher', 'Voucher'), grams('gold', 'Gold g'), grams('silver', 'Silver g'), money('value', 'Agreed value')],
      rows: (await db.oldGoldVoucher.findMany({ where: { voucherDate: { gte: from, lte: to } }, orderBy: { voucherDate: 'asc' } })).map((v) => ({
        date: day(v.voucherDate), voucher: v.voucherNo, gold: g(v.totalGoldGrossMg), silver: g(v.totalSilverGrossMg), value: rs(v.totalAgreedPaise), href: '/old-gold',
      })),
    }),
  },
  {
    id: 'girvi-register', group: 'Girvi', title: 'Girvi register with interest due', dated: false,
    run: async () => {
      const { loans, accounts } = await openGirvi();
      return {
        columns: [text('loan', 'Girvi'), date('date', 'Given'), text('customer', 'Customer'), money('principal', 'Principal'), money('interest', 'Interest today'), money('due', 'Total due'), grams('net', 'Net g')],
        rows: loans.map((l) => ({
          loan: l.loanNo, date: day(l.date), customer: l.customer.name, principal: rs(accounts.get(l.id)!.principalOpenPaise),
          interest: rs(accounts.get(l.id)!.interestDuePaise), due: rs(accounts.get(l.id)!.totalPayablePaise),
          net: g(l.items.reduce((n, i) => n + i.netWeightMg, 0)), href: `/customers/${l.customer.id}`,
        })),
      };
    },
  },
  {
    id: 'girvi-risk', group: 'Girvi', title: 'Girvi overdue and value risk', dated: false,
    run: async () => {
      const { loans, accounts } = await openGirvi();
      const rates = await getLiveDashboardRates();
      const today = todayInIndia();
      return {
        columns: [text('loan', 'Girvi'), text('customer', 'Customer'), text('phone', 'Phone'), date('dueDate', 'Due date'), money('due', 'Total due'), money('value', 'Metal value today'), { key: 'ltv', label: 'Due / value', type: 'percent' }, text('status', 'Status')],
        rows: loans
          .map((l) => {
            const value = l.items.reduce((n, i) => {
              const fine = (i.netWeightMg / 1000) * (parseFloat(i.purity) <= 24 && /k/i.test(i.purity) ? parseFloat(i.purity) / 24 : i.metal === 'SILVER' ? 0.9 : 0.916);
              return n + fine * (i.metal === 'SILVER' ? rates.silver999PerGram : rates.gold24PerGram);
            }, 0);
            const due = rs(accounts.get(l.id)!.totalPayablePaise);
            const ltv = value > 0 ? Math.round((due / value) * 1000) / 10 : 0;
            const late = Boolean(l.dueDate && day(l.dueDate) < today);
            return { loan: l.loanNo, customer: l.customer.name, phone: l.customer.phone, dueDate: l.dueDate ? day(l.dueDate) : '', due, value: Math.round(value), ltv, status: late ? 'Overdue' : ltv >= 90 ? 'Value risk' : '', href: `/customers/${l.customer.id}` };
          })
          .filter((r) => r.status),
      };
    },
  },
  {
    id: 'udhari-ageing', group: 'Udhari', title: 'Udhari due and ageing', dated: false,
    run: async () => ({
      columns: [text('customer', 'Customer'), text('phone', 'Phone'), text('no', 'Udhari no.'), date('promised', 'Promised'), { key: 'days', label: 'Days late', type: 'number' }, text('bucket', 'Age'), money('due', 'Still due')],
      rows: (await openCredits()).map((c) => {
        const days = Math.max(0, Math.floor((Date.now() - c.promiseDate.getTime()) / 86_400_000));
        return { customer: c.customer.name, phone: c.customer.phone, no: c.creditNo, promised: day(c.promiseDate), days, bucket: days ? ageBucket(days) : 'Not yet due', due: rs(c.outstandingPrincipalPaise), href: `/customers/${c.customer.id}` };
      }),
      chart: { x: 'bucket', y: 'due' },
    }),
  },
  {
    id: 'memo-held', group: 'Stock', title: 'Memo goods held from wholesalers', dated: false,
    run: async () => {
      const lines = await db.memoInLine.findMany({ where: { status: { in: ['RECEIVED', 'ON_HOLD'] } }, include: { memoIn: true } });
      return {
        columns: [text('memo', 'Memo'), text('wholesaler', 'Wholesaler'), text('category', 'Category'), grams('net', 'Net g')],
        rows: lines.map((l) => ({ memo: l.memoIn.shopMemoNo, wholesaler: l.memoIn.wholesalerVendorId, category: l.category, net: g(l.netMg), href: `/memo-in/${l.memoInId}` })),
      };
    },
  },
  {
    id: 'day-book', group: 'Accounts', title: 'Day book (every money movement)', dated: true,
    run: async (range) => ({
      columns: [date('date', 'Date'), text('about', 'About'), text('ref', 'Reference'), text('mode', 'Mode'), money('in', 'In'), money('out', 'Out')],
      rows: (await payments(range)).map((p) => ({
        date: day(p.businessDate), about: (p.flowKind ?? p.refType).replace(/_/g, ' '), ref: p.refId, mode: p.mode,
        in: p.direction === 'IN' ? rs(p.amountPaise) : 0, out: p.direction === 'OUT' ? rs(p.amountPaise) : 0,
      })),
    }),
  },
  {
    id: 'money-by-mode', group: 'Accounts', title: 'Cash, UPI, card and bank summary', dated: true,
    run: async (range) => {
      const rows = (await payments(range)).map((p) => ({ mode: p.mode, in: p.direction === 'IN' ? rs(p.amountPaise) : 0, out: p.direction === 'OUT' ? rs(p.amountPaise) : 0 }));
      return {
        columns: [text('mode', 'Mode'), count('count', 'Entries'), money('in', 'In'), money('out', 'Out')],
        rows: groupRows(rows, 'mode', ['in', 'out']),
        chart: { x: 'mode', y: 'in' },
      };
    },
  },
  {
    id: 'trial-balance', group: 'Accounts', title: 'Trial balance', dated: true,
    run: async ({ to }) => ({
      columns: [text('code', 'Code'), text('name', 'Account'), money('debit', 'Debit'), money('credit', 'Credit')],
      rows: (await accountTotals({ journalDate: { lte: to } })).map((a) => {
        const net = a.debit - a.credit;
        return { code: a.code, name: a.name, debit: net > 0n ? rs(net) : 0, credit: net < 0n ? rs(-net) : 0 };
      }),
    }),
  },
  {
    id: 'profit-loss', group: 'Accounts', title: 'Profit and loss', dated: true,
    run: async ({ from, to }) => ({
      columns: [text('type', 'Kind'), text('name', 'Account'), money('amount', 'Amount (+ income, − expense)')],
      rows: (await accountTotals({ journalDate: { gte: from, lte: to } }))
        .filter((a) => a.type === 'INCOME' || a.type === 'EXPENSE')
        .map((a) => ({ type: a.type === 'INCOME' ? 'Income' : 'Expense', name: a.name, amount: rs(a.credit - a.debit) })),
      note: 'Cost of goods sold is not posted yet, so this is not the full trading profit.',
    }),
  },
  {
    id: 'audit', group: 'Control', title: 'Who did what', dated: true,
    run: async ({ from, to }) => ({
      columns: [date('date', 'Date'), text('time', 'Time'), text('who', 'User'), text('action', 'Action'), text('what', 'On'), text('reason', 'Reason')],
      rows: (await db.activityLog.findMany({ where: { at: { gte: from, lte: new Date(to.getTime() + 86_400_000) } }, orderBy: { at: 'desc' }, take: 2000 })).map((a: any) => ({
        date: day(a.at), time: a.at.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }), who: a.userName ?? a.userId ?? '',
        action: String(a.action).replace(/_/g, ' '), what: `${a.entityType} ${a.entityId}`, reason: a.reasonText ?? '',
      })),
    }),
  },
];
