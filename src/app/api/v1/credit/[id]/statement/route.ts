import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { safeJsonResponse } from '@/lib/json';
import { todayInIndia } from '@/domain/dates';
import { udhariInterest } from '@/server/services/udhariDue';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = params;
    const { searchParams } = new URL(req.url);
    const asOfDate = searchParams.get('asOfDate') || todayInIndia();
    const simInterestOn = searchParams.get('simInterest'); // '1' | '0'
    const simRate = searchParams.get('simRate');
    const simTrigger = searchParams.get('simTrigger');
    const simCompounding = searchParams.get('simCompounding');

    const credit = await db.customerCredit.findUnique({
      where: { id },
      include: {
        customer: true,
        payments: { orderBy: { paymentDate: 'asc' } },
      },
    });

    if (!credit) {
      return NextResponse.json({ ok: false, error: 'Credit account not found' }, { status: 404 });
    }

    const linkedSale = credit.saleId
      ? await db.sale.findUnique({
          where: { id: credit.saleId },
          select: { invoiceNo: true, date: true, totalPaise: true },
        })
      : null;

    // The calculator's choices, when any, price the whole account on those terms
    const whatIf = {
      ...(simInterestOn === '1' || simInterestOn === '0' ? { chargeInterestIfOverdue: simInterestOn === '1' } : {}),
      ...(simRate !== null ? { ratePerMonthPct: parseFloat(simRate) || 0 } : {}),
      ...(simTrigger ? { interestStartTrigger: simTrigger as any } : {}),
      ...(simCompounding ? { compoundingMode: simCompounding as any } : {}),
    };
    const interestResult = udhariInterest(
      credit,
      new Date(asOfDate),
      credit.interestRule,
      Object.keys(whatIf).length ? whatIf : undefined,
    );

    return safeJsonResponse({
      ok: true,
      data: {
        credit: {
          ...credit,
          saleInvoiceNo: linkedSale?.invoiceNo || null,
          saleTotalPaise: linkedSale?.totalPaise?.toString() || null,
        },
        statement: interestResult,
        asOfDate,
      },
    });
  } catch (error: any) {
    console.error('Failed to get credit statement:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to generate credit statement' },
      { status: 500 }
    );
  }
}
