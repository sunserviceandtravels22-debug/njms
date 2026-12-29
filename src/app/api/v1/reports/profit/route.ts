// Implements: FR-RPT-03 | Screen: S-61 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §5
// The profit statement for a period, the bills with no cost, and recording those costs.
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { financialYearStart, todayInIndia } from '@/domain/dates';
import { billProfit, lineRevenue } from '@/domain/reports/profit';
import { guard } from '@/server/guard';
import { enterCost, readProfit } from '@/server/services/profit';
import { paiseFrom, udhariFailure } from '@/server/services/udhariRequest';

export const dynamic = 'force-dynamic';

const text = (v: bigint) => v.toString();

async function handleGET(req: NextRequest) {
  const today = todayInIndia();
  const from = req.nextUrl.searchParams.get('from') || financialYearStart(today);
  const to = req.nextUrl.searchParams.get('to') || today;
  const { statement: s, bills, unbilledGoodsPaise } = await readProfit(from, to);

  const missing = bills.flatMap((b) =>
    b.items
      .filter((i) => !i.returned && i.costPaise === null)
      .map((i) => ({
        saleItemId: i.line.id,
        invoiceNo: b.sale.invoiceNo,
        date: b.sale.date.toISOString().slice(0, 10),
        customer: b.sale.customer?.name ?? 'Walk-in',
        name: i.line.name,
        netGrams: i.line.netWeightMg / 1000,
        soldPaise: text(lineRevenue(b, i.totalPaise)),
        metalValuePaise: text(i.line.metalValuePaise),
      })),
  );
  const losses = bills
    .map((b) => ({ invoiceNo: b.sale.invoiceNo, date: b.sale.date.toISOString().slice(0, 10), profit: billProfit(b) }))
    .filter((b) => b.profit !== null && b.profit < 0n)
    .map((b) => ({ ...b, profit: text(b.profit!) }));
  const estimated = bills.flatMap((b) => b.items.filter((i) => !i.returned && i.line.costIsEstimate)).length;
  const named = (list: typeof s.expenses) => list.map((a) => ({ name: a.name, paise: text(a.paise) }));

  return NextResponse.json({
    ok: true,
    data: {
      from,
      to,
      salesPaise: text(s.salesPaise),
      costPaise: text(s.costPaise),
      grossPaise: text(s.grossPaise),
      otherIncome: named(s.otherIncome),
      expenses: named(s.expenses),
      netPaise: text(s.netPaise),
      unknownSalesPaise: text(s.unknownSalesPaise),
      unknownBills: s.unknownBills,
      unbilledGoodsPaise: text(unbilledGoodsPaise),
      estimatedLines: estimated,
      missing: missing.slice(0, 200),
      missingCount: missing.length,
      losses: losses.slice(0, 100),
    },
  });
}

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    const body = await req.json();
    const costPaise = paiseFrom(body.costRupees) ?? 0n;
    await db.$transaction((tx) => enterCost(tx, { saleItemId: String(body.saleItemId), costPaise, estimate: Boolean(body.estimate), userId: user.id }));
    return NextResponse.json({ ok: true, message: 'Cost recorded' });
  } catch (error: any) {
    const known = ['Enter the cost', 'Bill line not found', 'This bill was cancelled', 'This piece was returned'];
    if (known.includes(error?.message)) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
    return udhariFailure(error, 'Could not record the cost');
  }
}

export const GET = guard('REPORTS_PROFIT_COST', handleGET);
export const POST = guard('UDHARI_OWNER', handlePOST, { once: true });
