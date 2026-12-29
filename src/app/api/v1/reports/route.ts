// Implements: FR-RPT-01 | Screen: S-70 | Doc: docs/plans/2026-12-29-part7-sales-history.md §3
// Figures for the Report Centre. Everything is read from the records; a figure that
// cannot be worked out is sent as null and shown as "not known", never estimated.
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { monthStart, todayInIndia } from '@/domain/dates';
import { paiseToRupees } from '@/domain/money';
import { billProfit } from '@/domain/reports/profit';
import { girviAccounts } from '@/server/services/girviAccount';
import { isReturned } from '@/server/services/saleReversal';
import { guard } from '@/server/guard';
import { canSeeCost } from '@/server/permissions';

export const dynamic = 'force-dynamic';

const day = (d: Date) => d.toISOString().slice(0, 10);
const grams = (mg: number) => Math.round(mg) / 1000;

function profitOf(s: { taxablePaise: bigint; serviceChargePaise: bigint; items: Array<{ name: string; totalPaise: bigint; costPaise: bigint | null }> }) {
  const paise = billProfit({ ...s, items: s.items.map((i) => ({ totalPaise: i.totalPaise, costPaise: i.costPaise, returned: isReturned(i as never) })) });
  return paise === null ? null : paiseToRupees(paise);
}

async function handleGET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const today = todayInIndia();
    const start = searchParams.get('start') || monthStart(today);
    const end = searchParams.get('end') || today;

    const [sales, stock, rate, girvi, customers, udhari] = await Promise.all([
      db.sale.findMany({
        where: { status: { not: 'CANCELLED' }, date: { gte: new Date(start), lte: new Date(end) } },
        include: { items: true, customer: true },
        orderBy: { date: 'desc' },
      }),
      db.inventoryItem.findMany({
        where: { status: 'IN_STOCK' },
        select: { metal: true, netWeightMg: true, purityPpt: true, quantity: true },
      }),
      db.rateSnapshot.findFirst({ orderBy: { effectiveAt: 'desc' } }),
      db.girviLoan.findMany({ include: { customer: true, items: true }, orderBy: { createdAt: 'desc' } }),
      db.customer.findMany({ orderBy: { createdAt: 'desc' } }),
      db.customerCredit.groupBy({
        by: ['customerId'],
        where: { status: { in: ['OPEN', 'PARTIAL', 'OVERDUE'] } },
        _sum: { outstandingPrincipalPaise: true },
      }),
    ]);

    const invoices = sales.map((s) => s.invoiceNo);
    const payments = await db.payment.findMany({
      where: { refType: 'SALE', refId: { in: invoices }, direction: 'IN', reversedOfId: null },
      select: { refId: true, mode: true },
    });
    const modes = new Map<string, Set<string>>();
    for (const p of payments) modes.set(p.refId, (modes.get(p.refId) ?? new Set()).add(p.mode));

    const categories = new Map(
      (
        await db.inventoryItem.findMany({
          where: { id: { in: sales.flatMap((s) => s.items.map((i) => i.inventoryItemId ?? '')) } },
          select: { id: true, category: true },
        })
      ).map((i) => [i.id, i.category]),
    );

    const saleRows = sales.map((s) => {
      const kept = s.items.filter((i) => !isReturned(i));
      const first = kept[0] ?? s.items[0];
      return {
        id: s.id,
        invoiceNo: s.invoiceNo,
        saleDate: s.date.toISOString(),
        customerName: s.customer?.name || 'Walk-in Customer',
        customerPhone: s.customer?.phone || '',
        sellingPrice: paiseToRupees(s.totalPaise),
        // Known only when every piece on the bill has its cost recorded
        profit: canSeeCost(user.role) ? profitOf(s) : null,
        weightAtSale: grams(kept.reduce((n, i) => n + i.netWeightMg, 0)),
        paymentMethod: [...(modes.get(s.invoiceNo) ?? [])].join(' + ') || (s.paidPaise > 0n ? '' : 'UDHARI'),
        item: first
          ? {
              sku: first.tagNo || first.name,
              metalType: first.metal === 'GOLD' ? 'Gold' : first.metal === 'SILVER' ? 'Silver' : 'Platinum',
              category: categories.get(first.inventoryItemId ?? '') ?? '',
            }
          : null,
      };
    });
    const known = saleRows.filter((s) => s.profit !== null);

    // Stock value only when a rate has been entered
    const rateFor = (metal: string) => (metal === 'GOLD' ? rate?.gold24Paise : metal === 'SILVER' ? rate?.silver999Paise : null);
    let valuePaise = 0n;
    let unpriced = 0;
    const mass: Record<string, number> = { GOLD: 0, SILVER: 0 };
    for (const item of stock) {
      mass[item.metal] = (mass[item.metal] ?? 0) + item.netWeightMg;
      const perGram = rateFor(item.metal);
      if (perGram) valuePaise += (BigInt(Math.round((item.netWeightMg * item.purityPpt) / 1000)) * perGram) / 1000n;
      else unpriced++;
    }

    const accounts = await girviAccounts(girvi, new Date(today));
    const loans = girvi.map((g) => {
      const account = accounts.get(g.id)!;
      const open = ['ACTIVE', 'PARTIAL', 'OVERDUE'].includes(g.status);
      const ratePct = Number(g.interestRatePerMonthPct);
      return {
        id: g.id,
        loanNo: g.loanNo,
        customerName: g.customer?.name || 'Unknown',
        customerPhone: g.customer?.phone || '',
        date: day(g.date),
        dueDate: g.dueDate ? day(g.dueDate) : null,
        principalRupees: paiseToRupees(open ? account.principalOpenPaise : g.principalPaise),
        interestRatePct: ratePct,
        monthlyInterest: open ? Math.round((paiseToRupees(account.principalOpenPaise) * ratePct) / 100) : 0,
        status: g.status,
        open,
        overdue: open && Boolean(g.dueDate) && day(g.dueDate!) < today,
        totalGrossGrams: grams(g.items.reduce((n, i) => n + i.grossWeightMg, 0)),
        totalNetGrams: grams(g.items.reduce((n, i) => n + i.netWeightMg, 0)),
        totalValuation: paiseToRupees(g.items.reduce((n, i) => n + i.valuationPaise, 0n)),
        itemCount: g.items.length,
      };
    });
    const openLoans = loans.filter((l) => l.open);
    const total = (rows: typeof openLoans, pick: (l: (typeof openLoans)[number]) => number) => rows.reduce((n, l) => n + pick(l), 0);

    const owed = new Map(udhari.map((u) => [u.customerId, u._sum.outstandingPrincipalPaise ?? 0n]));

    const gstBills = sales.filter((s) => s.gstPaise > 0n);
    const sum = (pick: (s: (typeof sales)[number]) => bigint) => paiseToRupees(gstBills.reduce((n, s) => n + pick(s), 0n));

    return NextResponse.json({
      ok: true,
      data: {
        period: { start, end },
        sales: {
          items: saleRows,
          totalRevenue: paiseToRupees(sales.reduce((n, s) => n + s.totalPaise, 0n)),
          totalProfit: known.length ? known.reduce((n, s) => n + s.profit!, 0) : null,
          unknownProfitCount: canSeeCost(user.role) ? saleRows.length - known.length : 0,
          totalCount: saleRows.length,
        },
        inventory: {
          activeStockCount: stock.reduce((n, i) => n + i.quantity, 0),
          goldMassGrams: grams(mass.GOLD),
          silverMassGrams: grams(mass.SILVER),
          vaultValuationRupees: rate && unpriced === 0 ? paiseToRupees(valuePaise) : null,
        },
        girvi: {
          items: loans,
          activeCount: openLoans.length,
          totalPrincipalRupees: total(openLoans, (l) => l.principalRupees),
          totalValuationRupees: total(openLoans, (l) => l.totalValuation),
          monthlyInterestExpectedRupees: total(openLoans, (l) => l.monthlyInterest),
          overdueCount: openLoans.filter((l) => l.overdue).length,
        },
        customers: {
          totalCustomers: customers.length,
          totalCreditOutstandingRupees: paiseToRupees([...owed.values()].reduce((n, v) => n + v, 0n)),
          highRiskCount: customers.filter((c) => c.tag === 'RISK' || c.tag === 'BLOCKED').length,
          items: customers.map((c) => ({
            id: c.id,
            name: c.name,
            phone: c.phone,
            creditLimit: paiseToRupees(c.creditLimitPaise),
            currentBalance: paiseToRupees(owed.get(c.id) ?? 0n),
            status: 'ACTIVE',
            decision: c.tag,
          })),
        },
        tax: {
          billCount: gstBills.length,
          taxableAmount: sum((s) => s.taxablePaise),
          cgst: sum((s) => s.cgstPaise),
          sgst: sum((s) => s.sgstPaise),
          igst: sum((s) => s.igstPaise),
          totalTax: sum((s) => s.gstPaise),
        },
      },
    });
  } catch (error: any) {
    console.error('Report figures error:', error);
    return NextResponse.json({ ok: false, error: 'Failed to load the reports' }, { status: 500 });
  }
}

export const GET = guard('FINANCE_VIEW', handleGET);
