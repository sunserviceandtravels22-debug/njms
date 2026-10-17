import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { writeAuditLog } from '@/server/audit';
import { safeJsonResponse } from '@/lib/json';
import { computeCreditInterest } from '@/domain/interest/creditInterest';
import {
  CreditStatus,
  Direction,
  FlowKind,
  PayMode,
  PayRefType,
} from '@prisma/client';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = params;
    const body = await req.json();
    const {
      amountRupees,
      amountPaise,
      paymentDate,
      paymentMode = 'CASH',
      allocationOrder = 'INTEREST_FIRST',
      fundAccountId,
      notes,
    } = body;

    let pAmt = 0n;
    if (amountPaise) {
      pAmt = BigInt(amountPaise);
    } else if (amountRupees) {
      pAmt = BigInt(Math.round(parseFloat(amountRupees) * 100));
    }

    if (pAmt <= 0n) {
      return NextResponse.json({ ok: false, error: 'Payment amount must be greater than zero' }, { status: 400 });
    }

    const credit = await db.customerCredit.findUnique({
      where: { id },
      include: {
        customer: true,
        payments: true,
      },
    });

    if (!credit) {
      return NextResponse.json({ ok: false, error: 'Credit account not found' }, { status: 404 });
    }

    if (credit.status === CreditStatus.CLOSED) {
      return NextResponse.json({ ok: false, error: 'Credit account is already fully settled' }, { status: 400 });
    }

    const payDate = paymentDate ? new Date(paymentDate) : new Date();

    // Compute interest status up to payDate
    const calc = computeCreditInterest({
      principalPaise: credit.outstandingPrincipalPaise,
      agreementDate: credit.agreementDate,
      promiseDate: credit.promiseDate,
      asOfDate: payDate,
      gracePeriodDays: credit.gracePeriodDays,
      chargeInterestIfOverdue: credit.chargeInterestIfOverdue,
      interestPolicy: credit.interestPolicy as any,
      ratePerMonthPct: Number(credit.ratePerMonthPct),
      compoundingMode: credit.compoundingMode as any,
      allocationOrder: allocationOrder as any,
    });

    // Allocate payment
    let interestPaid = 0n;
    let principalPaid = 0n;

    if (allocationOrder === 'INTEREST_FIRST') {
      if (pAmt <= calc.accruedInterestPaise) {
        interestPaid = pAmt;
      } else {
        interestPaid = calc.accruedInterestPaise;
        principalPaid = pAmt - calc.accruedInterestPaise;
      }
    } else {
      // PRINCIPAL_FIRST
      if (pAmt <= credit.outstandingPrincipalPaise) {
        principalPaid = pAmt;
      } else {
        principalPaid = credit.outstandingPrincipalPaise;
        interestPaid = pAmt - credit.outstandingPrincipalPaise;
      }
    }

    const newOutstanding =
      credit.outstandingPrincipalPaise > principalPaid
        ? credit.outstandingPrincipalPaise - principalPaid
        : 0n;

    const isFullyClosed = newOutstanding === 0n;
    const datePrefix = payDate.toISOString().slice(2, 10).replace(/-/g, '');
    const receiptNo = `RCT-${datePrefix}-${Math.floor(1000 + Math.random() * 9000)}`;

    const txResult = await db.$transaction(async (tx) => {
      // 1. Create CreditPayment record
      const creditPayment = await tx.creditPayment.create({
        data: {
          creditId: id,
          paymentDate: payDate,
          amountPaise: pAmt,
          principalPaise: principalPaid,
          interestPaise: interestPaid,
          paymentMode: (paymentMode as PayMode) || PayMode.CASH,
          fundAccountId: fundAccountId || null,
          receiptNo,
          notes: notes?.trim() || null,
          byUserId: user.id,
        },
      });

      // 2. Update CustomerCredit record
      const updatedCredit = await tx.customerCredit.update({
        where: { id },
        data: {
          paidPrincipalPaise: credit.paidPrincipalPaise + principalPaid,
          paidInterestPaise: credit.paidInterestPaise + interestPaid,
          outstandingPrincipalPaise: newOutstanding,
          status: isFullyClosed ? CreditStatus.CLOSED : CreditStatus.PARTIAL,
        },
        include: {
          customer: true,
          payments: { orderBy: { paymentDate: 'desc' } },
        },
      });

      // 3. Post Cashbook Payment
      const cashbookPayment = await tx.payment.create({
        data: {
          businessDate: payDate,
          refType: PayRefType.CREDIT,
          refId: credit.id,
          direction: Direction.IN,
          flowKind: FlowKind.CREDIT_COLLECTION,
          mode: (paymentMode as PayMode) || PayMode.CASH,
          amountPaise: pAmt,
          fundAccountId: fundAccountId || null,
          createdById: user.id,
        },
      });

      return { creditPayment, updatedCredit, cashbookPayment };
    });

    await writeAuditLog({
      userId: user.id,
      action: 'CREDIT_PART_PAYMENT',
      entity: 'CustomerCredit',
      entityId: id,
      after: {
        receiptNo,
        customerName: credit.customer.name,
        amountRupees: Number(pAmt) / 100,
        principalPaidRupees: Number(principalPaid) / 100,
        interestPaidRupees: Number(interestPaid) / 100,
        remainingPrincipalRupees: Number(newOutstanding) / 100,
        status: isFullyClosed ? 'CLOSED' : 'PARTIAL',
      },
    });

    return safeJsonResponse({
      ok: true,
      message: `Payment of ₹${(Number(pAmt) / 100).toLocaleString('en-IN')} recorded successfully`,
      data: txResult,
    });
  } catch (error: any) {
    console.error('Failed to process credit part-payment:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to process credit part-payment' },
      { status: 500 }
    );
  }
}
