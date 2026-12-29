import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { safeJsonResponse } from '@/lib/json';
import { todayInIndia } from '@/domain/dates';
import { computeCreditInterest } from '@/domain/interest/creditInterest';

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

    const interestEnabled =
      simInterestOn === '1'
        ? true
        : simInterestOn === '0'
        ? false
        : credit.chargeInterestIfOverdue;

    const interestResult = computeCreditInterest({
      principalPaise: credit.principalPaise,
      interestRule: credit.interestRule,
      agreementDate: credit.agreementDate,
      promiseDate: credit.promiseDate,
      asOfDate: new Date(asOfDate),
      gracePeriodDays: credit.gracePeriodDays,
      chargeInterestIfOverdue: interestEnabled,
      interestPolicy: credit.interestPolicy as any,
      interestStartTrigger: (simTrigger || credit.interestStartTrigger) as any,
      customInterestStartDate: credit.customInterestStartDate,
      ratePerMonthPct: simRate !== null ? parseFloat(simRate) || 0 : Number(credit.ratePerMonthPct),
      compoundingMode: (simCompounding || credit.compoundingMode) as any,
      allocationOrder: credit.allocationOrder as any,
      payments: credit.payments.map((p) => ({
        date: p.paymentDate,
        amountPaise: p.amountPaise,
        principalPaidPaise: p.principalPaise,
        interestPaidPaise: p.interestPaise,
        waivedInterestPaise: p.waivedInterestPaise,
        paymentType: p.paymentType,
        settlementNote: p.settlementNote,
      })),
    });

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
