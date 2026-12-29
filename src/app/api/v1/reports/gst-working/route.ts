import { todayInIndia } from '@/domain/dates';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { safeJsonResponse } from '@/lib/json';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

async function handleGET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const fromStr = searchParams.get('from');
    const toStr = searchParams.get('to');

    const fromDate = fromStr ? new Date(fromStr) : new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    const toDate = toStr ? new Date(toStr) : new Date(todayInIndia());

    const sales = await db.sale.findMany({
      where: {
        createdAt: {
          gte: fromDate,
          lte: toDate,
        },
      },
      include: {
        customer: true,
      },
    });

    let b2bCount = 0;
    let b2cCount = 0;
    let totalTaxablePaise = 0n;
    let totalCgstPaise = 0n;
    let totalSgstPaise = 0n;
    let totalIgstPaise = 0n;
    let totalExemptPaise = 0n;
    let totalInvoicePaise = 0n;

    for (const sale of sales) {
      totalInvoicePaise += BigInt(sale.totalPaise);
      totalTaxablePaise += BigInt(sale.taxablePaise);
      totalCgstPaise += BigInt(sale.cgstPaise);
      totalSgstPaise += BigInt(sale.sgstPaise);
      totalIgstPaise += BigInt(sale.igstPaise);

      if (sale.gstMode === 'EXEMPT') {
        totalExemptPaise += BigInt(sale.totalPaise);
      }

      if (sale.customer?.pan || (sale.customer as any)?.gstin) {
        b2bCount++;
      } else {
        b2cCount++;
      }
    }

    return safeJsonResponse({
      ok: true,
      data: {
        period: {
          from: fromDate,
          to: toDate,
        },
        summary: {
          totalSalesCount: sales.length,
          b2bCount,
          b2cCount,
          totalTaxableRupees: Number(totalTaxablePaise) / 100,
          totalCgstRupees: Number(totalCgstPaise) / 100,
          totalSgstRupees: Number(totalSgstPaise) / 100,
          totalIgstRupees: Number(totalIgstPaise) / 100,
          totalGstRupees: Number(totalCgstPaise + totalSgstPaise + totalIgstPaise) / 100,
          totalExemptRupees: Number(totalExemptPaise) / 100,
          totalInvoiceRupees: Number(totalInvoicePaise) / 100,
        },
      },
    });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message || 'Failed to generate GST working' }, { status: 500 });
  }
}

export const GET = guard('FINANCE_VIEW', handleGET);
