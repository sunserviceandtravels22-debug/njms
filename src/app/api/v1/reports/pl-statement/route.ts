// Sprint 9: P&L Statement API Route
// GET /api/v1/reports/pl-statement?from=YYYY-MM-DD&to=YYYY-MM-DD

import { financialYearStart, todayInIndia } from '@/domain/dates';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { SaleStatus } from '@prisma/client';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

async function handleGET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const fromStr = searchParams.get('from') || financialYearStart(todayInIndia());
    const toStr = searchParams.get('to') || todayInIndia();

    const fromDate = new Date(fromStr);
    const toDate = new Date(toStr);
    toDate.setHours(23, 59, 59, 999);

    const client = db as any;

    // Pull all GL journal lines within date range
    let incomeTotal = 0n;
    let expenseTotal = 0n;

    const incomeAccounts: any[] = [];
    const expenseAccounts: any[] = [];

    if (client.glAccount && client.glLine) {
      const accounts = await client.glAccount.findMany({
        where: { type: { in: ['INCOME', 'EXPENSE'] }, active: true },
        include: {
          lines: {
            include: { journal: { select: { journalDate: true } } },
          },
        },
      });

      for (const acc of accounts) {
        let debit = 0n;
        let credit = 0n;
        for (const line of acc.lines) {
          const jDate = new Date(line.journal.journalDate);
          if (jDate >= fromDate && jDate <= toDate) {
            debit += BigInt(line.debitPaise);
            credit += BigInt(line.creditPaise);
          }
        }

        const net = acc.normalBalance === 'CREDIT' ? credit - debit : debit - credit;
        if (net === 0n) continue;

        if (acc.type === 'INCOME') {
          incomeTotal += net;
          incomeAccounts.push({ code: acc.code, name: acc.name, netPaise: net.toString() });
        } else {
          expenseTotal += net;
          expenseAccounts.push({ code: acc.code, name: acc.name, netPaise: net.toString() });
        }
      }
    }

    // Also aggregate from Sale and Payment tables as fallback
    let directSaleRevenuePaise = 0n;
    try {
      const sales = await db.sale.findMany({
        where: {
          date: { gte: fromDate, lte: toDate },
          status: { not: SaleStatus.CANCELLED },
        },
        select: { totalPaise: true, gstPaise: true, discountPaise: true },
      });
      for (const s of sales) {
        directSaleRevenuePaise += BigInt(s.totalPaise ?? 0);
      }
    } catch {
      // Sale model may not have invoiceDate directly
    }

    const netProfitPaise = incomeTotal - expenseTotal;

    return NextResponse.json({
      ok: true,
      data: {
        from: fromStr,
        to: toStr,
        incomeAccounts,
        expenseAccounts,
        incomeTotalPaise: incomeTotal.toString(),
        expenseTotalPaise: expenseTotal.toString(),
        netProfitPaise: netProfitPaise.toString(),
        directSaleRevenuePaise: directSaleRevenuePaise.toString(),
        note: 'GL-based P&L. Use directSaleRevenuePaise if GL not yet seeded.',
      },
    });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message || 'P&L failed' }, { status: 500 });
  }
}

export const GET = guard('REPORTS_PROFIT_COST', handleGET);
