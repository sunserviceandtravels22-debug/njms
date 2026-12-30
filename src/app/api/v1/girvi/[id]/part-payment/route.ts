import { todayInIndia } from '@/domain/dates';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { rupeesToPaise, paiseToRupees } from '@/domain/money';
import { girviAccount } from '@/server/services/girviAccount';
import { GirviError, payModeOf, receiveGirviMoney } from '@/server/services/girviReceipts';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const loan = await db.girviLoan.findUnique({
      where: { id: params.id },
      include: { customer: true },
    });

    if (!loan) {
      return NextResponse.json({ ok: false, error: 'Girvi loan not found' }, { status: 404 });
    }

    const body = await req.json();
    const {
      principalPaidRupees = 0,
      interestPaidRupees = 0,
      totalPaidRupees,
      allocationOrder = 'INTEREST_FIRST',
      paymentMode = 'CASH',
      paymentDate,
      notes,
    } = body;

    const payDate = paymentDate ? new Date(paymentDate) : new Date(todayInIndia());
    const { interestDuePaise } = await girviAccount(loan, payDate);

    let pPaid = parseFloat(principalPaidRupees) || 0;
    let iPaid = parseFloat(interestPaidRupees) || 0;

    // Support unified counter payment entry split automatically by INTEREST_FIRST or PRINCIPAL_FIRST
    if (totalPaidRupees !== undefined && totalPaidRupees !== null && pPaid === 0 && iPaid === 0) {
      const lump = Math.max(0, parseFloat(totalPaidRupees) || 0);
      const dueInt = paiseToRupees(interestDuePaise);
      if (allocationOrder === 'PRINCIPAL_FIRST') {
        const principalCap = paiseToRupees(loan.principalPaise);
        pPaid = Math.min(lump, principalCap);
        iPaid = Math.max(0, Math.round((lump - pPaid) * 100) / 100);
      } else {
        iPaid = Math.min(lump, dueInt);
        pPaid = Math.max(0, Math.round((lump - iPaid) * 100) / 100);
      }
    }

    const result = await db.$transaction((tx) =>
      receiveGirviMoney(tx, {
        loan,
        principalPaise: rupeesToPaise(pPaid),
        interestPaise: rupeesToPaise(iPaid),
        interestDuePaise,
        mode: payModeOf(paymentMode),
        date: payDate,
        userId: user.id,
        note: notes,
      }),
    );

    return NextResponse.json({
      ok: true,
      message: `Receipt ${result.receiptNo}: ₹${(pPaid + iPaid).toLocaleString('en-IN')} recorded.`,
      data: {
        id: result.loan.id,
        loanNo: result.loan.loanNo,
        receiptNo: result.receiptNo,
        principalPaidRupees: pPaid,
        interestPaidRupees: iPaid,
        remainingPrincipalRupees: paiseToRupees(result.loan.principalPaise),
        status: result.loan.status,
      },
    });
  } catch (error: any) {
    if (error instanceof GirviError) return NextResponse.json({ ok: false, error: error.message }, { status: error.status });
    console.error('Part-payment girvi error:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Failed to process partial payment' }, { status: 500 });
  }
}

export const POST = guard('PAYMENT_TAKE', handlePOST, { once: true });
