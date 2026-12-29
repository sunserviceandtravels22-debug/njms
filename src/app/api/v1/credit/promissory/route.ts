import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { writeAuditLog } from '@/server/audit';
import { safeJsonResponse } from '@/lib/json';
import { CreditStatus } from '@prisma/client';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const {
      customerId,
      saleId,
      principalRupees,
      principalPaise,
      agreementDate,
      promiseDate,
      gracePeriodDays = 7,
      chargeInterestIfOverdue = false,
      interestPolicy = 'INTEREST_FREE_IF_ON_TIME',
      interestStartTrigger = 'AFTER_PROMISE_DATE',
      customInterestStartDate,
      ratePerMonthPct = 0,
      compoundingMode = 'SIMPLE',
      allocationOrder = 'INTEREST_FIRST',
      guarantorName,
      guarantorPhone,
      guarantorRelation,
      promissoryNoteSigned = false,
      notes,
    } = body;

    if (!customerId) {
      return NextResponse.json({ ok: false, error: 'Customer ID is required' }, { status: 400 });
    }
    if (!promiseDate) {
      return NextResponse.json({ ok: false, error: 'Promise repayment date is required' }, { status: 400 });
    }

    let pPaise = 0n;
    if (principalPaise) {
      pPaise = BigInt(principalPaise);
    } else if (principalRupees) {
      pPaise = BigInt(Math.round(parseFloat(principalRupees) * 100));
    }

    if (pPaise <= 0n) {
      return NextResponse.json({ ok: false, error: 'Valid principal amount is required' }, { status: 400 });
    }

    const agrDate = agreementDate ? new Date(agreementDate) : new Date();
    const prmDate = new Date(promiseDate);
    const datePrefix = agrDate.toISOString().slice(2, 10).replace(/-/g, '');
    const creditNo = `CR-${datePrefix}-${Math.floor(1000 + Math.random() * 9000)}`;

    const credit = await db.customerCredit.create({
      data: {
        creditNo,
        saleId: saleId || null,
        customerId,
        principalPaise: pPaise,
        agreementDate: agrDate,
        promiseDate: prmDate,
        gracePeriodDays: Number(gracePeriodDays) || 7,
        chargeInterestIfOverdue: Boolean(chargeInterestIfOverdue),
        interestPolicy,
        interestStartTrigger,
        customInterestStartDate: customInterestStartDate ? new Date(customInterestStartDate) : null,
        ratePerMonthPct: Number(ratePerMonthPct) || 0,
        compoundingMode,
        allocationOrder,
        status: CreditStatus.OPEN,
        outstandingPrincipalPaise: pPaise,
        guarantorName: guarantorName?.trim() || null,
        guarantorPhone: guarantorPhone?.trim() || null,
        guarantorRelation: guarantorRelation?.trim() || null,
        promissoryNoteSigned: Boolean(promissoryNoteSigned),
        notes: notes?.trim() || null,
        createdById: user.id,
      },
      include: {
        customer: true,
      },
    });

    await writeAuditLog({
      userId: user.id,
      action: 'CREATE_PROMISSORY_CREDIT',
      entity: 'CustomerCredit',
      entityId: credit.id,
      after: {
        creditNo: credit.creditNo,
        customerName: credit.customer.name,
        principalRupees: Number(pPaise) / 100,
        promiseDate: prmDate.toISOString().slice(0, 10),
      },
    });

    return safeJsonResponse({
      ok: true,
      data: credit,
    });
  } catch (error: any) {
    console.error('Failed to create promissory credit:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to create promissory credit' },
      { status: 500 }
    );
  }
}

export const POST = guard('PAYMENT_TAKE', handlePOST, { once: true });
