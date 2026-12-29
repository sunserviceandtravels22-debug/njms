import { todayInIndia } from '@/domain/dates';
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
import { guard } from '@/server/guard';
import { postUdhariReceipt } from '@/server/services/accounting';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest, { params }: { params: { id: string } }) {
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
      agreedInterestRupees,
      agreedPrincipalRupees,
      waivedInterestRupees = 0,
      paymentDate,
      paymentMode = 'CASH',
      allocationOrder = 'INTEREST_FIRST', // INTEREST_FIRST | PRINCIPAL_FIRST | INTEREST_ONLY | PRINCIPAL_ONLY | CUSTOM_SPLIT
      settlementNote,
      fundAccountId,
      notes,
    } = body;

    const hasCustomSplit =
      agreedInterestRupees !== undefined || agreedPrincipalRupees !== undefined;

    let pAmt = 0n;
    if (amountPaise) {
      pAmt = BigInt(amountPaise);
    } else if (amountRupees !== undefined && amountRupees !== '' && Number(amountRupees) > 0) {
      pAmt = BigInt(Math.round(parseFloat(amountRupees) * 100));
    } else if (hasCustomSplit) {
      const aInt = Math.max(0, parseFloat(agreedInterestRupees) || 0);
      const aPrin = Math.max(0, parseFloat(agreedPrincipalRupees) || 0);
      pAmt = BigInt(Math.round((aInt + aPrin) * 100));
    }

    if (pAmt <= 0n && !(parseFloat(waivedInterestRupees) > 0)) {
      return NextResponse.json({ ok: false, error: 'Payment amount must be greater than zero' }, { status: 400 });
    }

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

    if (credit.status === CreditStatus.CLOSED) {
      return NextResponse.json({ ok: false, error: 'Credit account is already fully settled' }, { status: 400 });
    }

    const payDate = paymentDate ? new Date(paymentDate) : new Date(todayInIndia());

    // Compute exact running-balance period interest up to payDate
    const calc = computeCreditInterest({
      principalPaise: credit.principalPaise,
      interestRule: credit.interestRule,
      agreementDate: credit.agreementDate,
      promiseDate: credit.promiseDate,
      asOfDate: payDate,
      gracePeriodDays: credit.gracePeriodDays,
      chargeInterestIfOverdue: credit.chargeInterestIfOverdue,
      interestPolicy: credit.interestPolicy as any,
      interestStartTrigger: credit.interestStartTrigger as any,
      customInterestStartDate: credit.customInterestStartDate,
      ratePerMonthPct: Number(credit.ratePerMonthPct),
      compoundingMode: credit.compoundingMode as any,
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

    const suggestedInterestPaise = calc.accruedInterestPaise;

    // Allocate payment based on Agreed Split or Policy
    let interestPaid = 0n;
    let principalPaid = 0n;
    let waivedInterestPaise = BigInt(Math.max(0, Math.round((parseFloat(waivedInterestRupees) || 0) * 100)));

    if (hasCustomSplit || allocationOrder === 'CUSTOM_SPLIT') {
      interestPaid = BigInt(Math.max(0, Math.round((parseFloat(agreedInterestRupees) || 0) * 100)));
      principalPaid = BigInt(Math.max(0, Math.round((parseFloat(agreedPrincipalRupees) || 0) * 100)));
      pAmt = interestPaid + principalPaid;
      if (waivedInterestPaise === 0n && suggestedInterestPaise > interestPaid && (principalPaid >= credit.outstandingPrincipalPaise)) {
        // Full settlement where agreed interest was discounted
        waivedInterestPaise = suggestedInterestPaise - interestPaid;
      }
    } else if (allocationOrder === 'INTEREST_ONLY') {
      interestPaid = pAmt;
      principalPaid = 0n;
    } else if (allocationOrder === 'PRINCIPAL_ONLY' || allocationOrder === 'PRINCIPAL_FIRST') {
      if (pAmt <= credit.outstandingPrincipalPaise) {
        principalPaid = pAmt;
      } else {
        principalPaid = credit.outstandingPrincipalPaise;
        interestPaid = pAmt - credit.outstandingPrincipalPaise;
      }
    } else {
      // INTEREST_FIRST
      if (pAmt <= suggestedInterestPaise) {
        interestPaid = pAmt;
      } else {
        interestPaid = suggestedInterestPaise;
        principalPaid = Math.min(Number(pAmt - suggestedInterestPaise), Number(credit.outstandingPrincipalPaise))
          ? BigInt(Math.min(Number(pAmt - suggestedInterestPaise), Number(credit.outstandingPrincipalPaise)))
          : 0n;
        const remainder = pAmt - suggestedInterestPaise;
        principalPaid = remainder <= credit.outstandingPrincipalPaise ? remainder : credit.outstandingPrincipalPaise;
        if (remainder > credit.outstandingPrincipalPaise) {
          interestPaid += remainder - credit.outstandingPrincipalPaise;
        }
      }
    }

    const newOutstanding =
      credit.outstandingPrincipalPaise > principalPaid
        ? credit.outstandingPrincipalPaise - principalPaid
        : 0n;

    // Interest still unpaid keeps the account open even when the principal is cleared
    const isFullyClosed = newOutstanding === 0n && interestPaid + waivedInterestPaise >= suggestedInterestPaise;
    const toPrincipal = principalPaid > credit.outstandingPrincipalPaise ? credit.outstandingPrincipalPaise : principalPaid;
    const datePrefix = payDate.toISOString().slice(2, 10).replace(/-/g, '');
    const receiptNo = `RCT-${datePrefix}-${Math.floor(1000 + Math.random() * 9000)}`;

    const txResult = await db.$transaction(async (tx) => {
      // 1. Create CreditPayment record with Suggested vs Agreed breakdown
      const creditPayment = await tx.creditPayment.create({
        data: {
          creditId: id,
          paymentDate: payDate,
          amountPaise: pAmt,
          principalPaise: principalPaid,
          interestPaise: interestPaid,
          suggestedInterestPaise,
          waivedInterestPaise,
          paymentType: allocationOrder || 'INTEREST_FIRST',
          settlementNote: settlementNote?.trim() || null,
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

      await postUdhariReceipt(tx, {
        refId: cashbookPayment.id,
        date: payDate,
        userId: user.id,
        mode: cashbookPayment.mode,
        principalPaise: toPrincipal,
        interestPaise: interestPaid,
        advancePaise: principalPaid - toPrincipal,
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

export const POST = guard('PAYMENT_TAKE', handlePOST, { once: true });
