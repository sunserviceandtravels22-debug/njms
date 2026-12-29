import { todayInIndia } from '@/domain/dates';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { writeAuditLog } from '@/server/audit';
import { safeJsonResponse } from '@/lib/json';
import { CreditStatus } from '@prisma/client';
import { guard } from '@/server/guard';
import { UdhariError, validDate } from '@/server/services/udhariPayments';
import { postUdhariGiven, runInTransaction } from '@/server/services/accounting';
import { Direction, FlowKind, PayMode, PayRefType } from '@prisma/client';
import { dayNumber } from '@/server/services/numbers';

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
      source = 'GOODS', // CASH_GIVEN = money handed over today
      paymentMode = 'CASH',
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

    const given = validDate(agreementDate || todayInIndia(), 'udhari date');
    const due = validDate(promiseDate, 'due date');
    const refuse = (error: string) => NextResponse.json({ ok: false, error }, { status: 400 });
    if (given > todayInIndia()) return refuse('The udhari date cannot be in the future');
    if (due < given) return refuse('The due date cannot be before the udhari was given');
    const grace = gracePeriodDays === '' || gracePeriodDays === null ? 7 : Number(gracePeriodDays);
    if (!Number.isInteger(grace) || grace < 0 || grace > 3650) return refuse('Grace days must be 0 or more');
    const rate = Number(ratePerMonthPct) || 0;
    if (rate < 0 || rate > 100) return refuse('The rate must be between 0 and 100% a month');

    const agrDate = new Date(given);
    const prmDate = new Date(due);
    const datePrefix = agrDate.toISOString().slice(2, 10).replace(/-/g, '');
    const creditNo = await dayNumber(db, 'CR', 'udhari_no', agrDate);

    const credit = await runInTransaction(async (tx) => {
      const created = await tx.customerCredit.create({
      data: {
        creditNo,
        saleId: saleId || null,
        customerId,
        principalPaise: pPaise,
        agreementDate: agrDate,
        promiseDate: prmDate,
        gracePeriodDays: grace,
        chargeInterestIfOverdue: Boolean(chargeInterestIfOverdue),
        interestPolicy,
        interestStartTrigger,
        customInterestStartDate: customInterestStartDate ? new Date(customInterestStartDate) : null,
        ratePerMonthPct: rate,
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

      // A bill already has its own accounts entry
      if (!saleId) {
        const cashMode = source === 'CASH_GIVEN' ? ((['UPI', 'BANK'].includes(paymentMode) ? paymentMode : 'CASH') as PayMode) : null;
        if (cashMode) {
          await tx.payment.create({
            data: {
              businessDate: agrDate,
              refType: PayRefType.CREDIT,
              refId: created.id,
              direction: Direction.OUT,
              flowKind: FlowKind.CREDIT_GIVEN,
              mode: cashMode,
              amountPaise: pPaise,
              createdById: user.id,
            },
          });
        }
        await postUdhariGiven(tx, { refId: created.id, date: agrDate, userId: user.id, paise: pPaise, cashMode });
      }
      return created;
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

    const open = await db.customerCredit.aggregate({
      where: { customerId, status: { notIn: ['CLOSED', 'WRITTEN_OFF'] } },
      _sum: { outstandingPrincipalPaise: true },
    });
    const owes = open._sum.outstandingPrincipalPaise ?? 0n;
    const limit = credit.customer.creditLimitPaise;
    const rs = (p: bigint) => `₹${(Number(p) / 100).toLocaleString('en-IN')}`;

    return safeJsonResponse({
      ok: true,
      data: credit,
      warning: limit > 0n && owes > limit ? `${credit.customer.name} now owes ${rs(owes)}, above the limit of ${rs(limit)}` : null,
    });
  } catch (error: any) {
    if (error instanceof UdhariError) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
    console.error('Failed to create promissory credit:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to create promissory credit' },
      { status: 500 }
    );
  }
}

export const POST = guard('PAYMENT_TAKE', handlePOST, { once: true });
