// Implements: FR-RPT-03 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §5
// The summary on the accounts screen: the same figures as the profit statement.
import { NextRequest, NextResponse } from 'next/server';
import { financialYearStart, todayInIndia } from '@/domain/dates';
import { guard } from '@/server/guard';
import { readProfit } from '@/server/services/profit';

export const dynamic = 'force-dynamic';

async function handleGET(req: NextRequest) {
  const today = todayInIndia();
  const from = req.nextUrl.searchParams.get('from') || financialYearStart(today);
  const to = req.nextUrl.searchParams.get('to') || today;
  const { statement: s } = await readProfit(from, to);
  return NextResponse.json({
    ok: true,
    data: {
      from,
      to,
      incomeTotalPaise: (s.salesPaise + s.otherIncomePaise).toString(),
      expenseTotalPaise: (s.costPaise + s.expensesPaise).toString(),
      netProfitPaise: s.netPaise.toString(),
      unknownBills: s.unknownBills,
      unknownSalesPaise: s.unknownSalesPaise.toString(),
    },
  });
}

export const GET = guard('REPORTS_PROFIT_COST', handleGET);
