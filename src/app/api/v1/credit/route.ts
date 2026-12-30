import { todayInIndia } from '@/domain/dates';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { writeAuditLog } from '@/server/audit';
import { db } from '@/server/db';
import { safeJsonResponse } from '@/lib/json';
import { Direction, PayRefType, FlowKind, PayMode, CreditStatus } from '@prisma/client';
import { rupeesToPaise, paiseToRupees } from '@/domain/money';

import { guard } from '@/server/guard';
import { postUdhariReceipt, runInTransaction } from '@/server/services/accounting';

import { livePayments, udhariDue, udhariInterest } from '@/server/services/udhariDue';
import { receivePayment } from '@/server/services/udhariPayments';
import { roundOffPaise, udhariFailure } from '@/server/services/udhariRequest';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const search = searchParams.get('search')?.trim() || '';
    const status = searchParams.get('status');
    const customerIdFilter = searchParams.get('customerId')?.trim() || '';
    const interestFilter = searchParams.get('interest')?.trim() || 'ALL'; // ALL | ON | OFF

    // 1. Fetch active CustomerCredit promissory agreements
    const whereCredits: any = {};
    if (status && status !== 'ALL') {
      whereCredits.status = status as CreditStatus;
    }
    if (customerIdFilter) {
      whereCredits.customerId = customerIdFilter;
    }
    if (interestFilter === 'ON') {
      whereCredits.chargeInterestIfOverdue = true;
    } else if (interestFilter === 'OFF') {
      whereCredits.chargeInterestIfOverdue = false;
    }
    if (search) {
      whereCredits.OR = [
        { creditNo: { contains: search } },
        { customer: { name: { contains: search } } },
        { customer: { phone: { contains: search } } },
      ];
    }

    const [promissoryCredits, customers] = await Promise.all([
      db.customerCredit.findMany({
        where: whereCredits,
        include: {
          customer: true,
          payments: { orderBy: { paymentDate: 'desc' } },
        },
        orderBy: [{ promiseDate: 'asc' }, { createdAt: 'desc' }],
      }),
      db.customer.findMany({
        where: search
          ? {
              OR: [
                { name: { contains: search } },
                { phone: { contains: search } },
              ],
            }
          : undefined,
        include: { customerCredits: true },
        orderBy: { name: 'asc' },
      }),
    ]);

    const now = new Date(todayInIndia());
    const saleIds = promissoryCredits
      .map((c) => c.saleId)
      .filter((sid): sid is string => Boolean(sid));
    const linkedSales = saleIds.length > 0
      ? await db.sale.findMany({
          where: { id: { in: saleIds } },
          select: { id: true, invoiceNo: true, totalPaise: true, paidPaise: true },
        })
      : [];
    const salesMap = new Map(linkedSales.map((s) => [s.id, s]));

    // 2. Compute Aging Buckets & Running-Balance Suggested Interest on each Khata tx
    let totalOutstandingPaise = 0n;
    let totalSuggestedInterestPaise = 0n;
    let aging0To30Paise = 0n;
    let aging31To60Paise = 0n;
    let aging60PlusPaise = 0n;
    let totalOverdueCount = 0;

    const formattedCredits = promissoryCredits.map((c) => {
      const outstanding = c.outstandingPrincipalPaise;
      totalOutstandingPaise += outstanding;

      const calc = udhariInterest(c, now);
      const payments = livePayments(c.payments);

      totalSuggestedInterestPaise += calc.accruedInterestPaise;

      const pDate = new Date(c.promiseDate);
      const isOverdue = now > pDate && c.status !== CreditStatus.CLOSED && c.status !== CreditStatus.WRITTEN_OFF;
      let daysOverdue = 0;

      if (isOverdue) {
        totalOverdueCount++;
        daysOverdue = Math.max(0, Math.floor((now.getTime() - pDate.getTime()) / (1000 * 60 * 60 * 24)));
        if (daysOverdue <= 30) {
          aging0To30Paise += outstanding;
        } else if (daysOverdue <= 60) {
          aging31To60Paise += outstanding;
        } else {
          aging60PlusPaise += outstanding;
        }
      }

      const lastPaymentDate = payments.length > 0 ? new Date(payments[0].paymentDate) : null;
      const ackMatch = c.notes?.match(/\[BalanceConfirmed\s+(\d{4}-\d{2}-\d{2})/);
      const lastAckDate = ackMatch ? new Date(ackMatch[1]) : null;
      const clockAnchor = [c.agreementDate, lastPaymentDate, lastAckDate]
        .filter((d): d is Date => d instanceof Date && !isNaN(d.getTime()))
        .sort((a, b) => b.getTime() - a.getTime())[0] || new Date(c.agreementDate);

      const limitationExpiry = new Date(clockAnchor);
      limitationExpiry.setFullYear(limitationExpiry.getFullYear() + 3);
      const daysToExpiry = Math.ceil((limitationExpiry.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
      const limitationStatus =
        c.status === CreditStatus.CLOSED || c.status === CreditStatus.WRITTEN_OFF
          ? 'SETTLED'
          : daysToExpiry <= 0
          ? 'EXPIRED'
          : daysToExpiry <= 90
          ? 'EXPIRING_SOON'
          : 'OK';

      const linkedSale = c.saleId ? salesMap.get(c.saleId) : null;

      return {
        id: c.id,
        creditNo: c.creditNo,
        saleId: c.saleId,
        saleInvoiceNo: linkedSale?.invoiceNo || null,
        saleTotalRupees: linkedSale ? Number(linkedSale.totalPaise) / 100 : null,
        customerId: c.customerId,
        customerName: c.customer.name,
        customerPhone: c.customer.phone,
        principalRupees: Number(c.principalPaise) / 100,
        paidPrincipalRupees: Number(c.paidPrincipalPaise) / 100,
        paidInterestRupees: Number(c.paidInterestPaise) / 100,
        outstandingRupees: Number(c.outstandingPrincipalPaise) / 100,
        suggestedAccruedInterestRupees: Number(calc.accruedInterestPaise) / 100,
        totalDueWithInterestRupees: Number(calc.totalOutstandingPayablePaise) / 100,
        chargeInterestIfOverdue: c.chargeInterestIfOverdue,
        interestStartTrigger: c.interestStartTrigger,
        customInterestStartDate: c.customInterestStartDate
          ? c.customInterestStartDate.toISOString().slice(0, 10)
          : null,
        compoundingMode: c.compoundingMode,
        agreementDate: c.agreementDate.toISOString().slice(0, 10),
        promiseDate: c.promiseDate.toISOString().slice(0, 10),
        limitationExpiryDate: limitationExpiry.toISOString().slice(0, 10),
        limitationStatus,
        daysToExpiry,
        gracePeriodDays: c.gracePeriodDays,
        ratePerMonthPct: Number(c.ratePerMonthPct),
        isOverdue,
        daysOverdue,
        status: c.status,
        guarantorName: c.guarantorName,
        guarantorPhone: c.guarantorPhone,
        promissoryNoteSigned: c.promissoryNoteSigned,
        notes: c.notes,
        paymentsCount: payments.length,
      };
    });

    // 3. What each customer owes, from their udhari accounts
    const formattedCustomers = customers.map((c) => {
      const open = c.customerCredits.filter((k) => k.status !== CreditStatus.CLOSED && k.status !== CreditStatus.WRITTEN_OFF);
      const outstandingPaise = open.reduce((sum, k) => sum + k.outstandingPrincipalPaise, 0n);

      return {
        id: c.id,
        name: c.name,
        phone: c.phone,
        tag: c.tag,
        creditLimitRupees: paiseToRupees(c.creditLimitPaise),
        outstandingRupees: paiseToRupees(outstandingPaise),
        activeCreditsCount: open.length,
      };
    });

    return safeJsonResponse({
      ok: true,
      data: formattedCustomers,
      promissoryCredits: formattedCredits,
      summary: {
        totalOutstandingRupees: Number(totalOutstandingPaise) / 100,
        totalSuggestedInterestRupees: Number(totalSuggestedInterestPaise) / 100,
        totalOverdueCount,
        aging0To30Rupees: Number(aging0To30Paise) / 100,
        aging31To60Rupees: Number(aging31To60Paise) / 100,
        aging60PlusRupees: Number(aging60PlusPaise) / 100,
      },
    });
  } catch (error: any) {
    console.error('Fetch credit error:', error);
    return NextResponse.json({ ok: false, error: 'Failed to fetch credit accounts' }, { status: 500 });
  }
}

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { customerId, amountRupees, paymentMode = 'CASH', notes } = body;
    const chosen: string[] = Array.isArray(body.creditIds) ? body.creditIds.map(String) : [];

    const amt = parseFloat(amountRupees);
    if (!amt || amt <= 0) {
      return NextResponse.json(
        { ok: false, error: 'Collection amount in Rupees (₹) is required' },
        { status: 400 }
      );
    }

    const pAmt = rupeesToPaise(amt);

    const cust = await db.customer.findUnique({
      where: { id: customerId },
      include: {
        customerCredits: {
          // A disputed entry is left alone unless it is picked by name
          where: { status: { notIn: [CreditStatus.CLOSED, CreditStatus.WRITTEN_OFF] }, ...(chosen.length ? { id: { in: chosen } } : { disputedNote: null }) },
          orderBy: { promiseDate: 'asc' },
        },
      },
    });

    if (!cust) {
      return NextResponse.json({ ok: false, error: 'Customer not found' }, { status: 404 });
    }

    const mode = (paymentMode as PayMode) || PayMode.CASH;
    const limit = await roundOffPaise();

    // One transaction: oldest dues first, anything extra stays as the customer's advance
    const receipts: Array<{ receiptNo: string | null; paymentId: string; rupees: number }> = [];
    const payment = await runInTransaction(async (tx) => {
      let remaining = pAmt;
      for (const account of cust.customerCredits) {
        if (remaining <= 0n) break;
        const full = await tx.customerCredit.findUniqueOrThrow({ where: { id: account.id }, include: { payments: true } });
        const due = udhariDue(full, todayInIndia()).totalPaise;
        const part = remaining < due ? remaining : due;
        if (part <= 0n) continue;
        const { creditPayment } = await receivePayment(tx, {
          creditId: account.id,
          userId: user.id,
          isOwner: false,
          roundOffPaise: limit,
          choice: 'INTEREST_FIRST',
          amountPaise: part,
          mode,
          notes: notes || 'General Khata Collection',
        });
        receipts.push({ receiptNo: creditPayment.receiptNo, paymentId: creditPayment.id, rupees: Number(part) / 100 });
        remaining -= part;
      }

      if (remaining <= 0n) return { id: customerId };
      const extra = await tx.payment.create({
        data: {
          businessDate: new Date(todayInIndia()),
          refType: PayRefType.CREDIT,
          refId: customerId,
          direction: Direction.IN,
          flowKind: FlowKind.CREDIT_COLLECTION,
          mode,
          amountPaise: remaining,
          createdById: user.id,
        },
      });
      await postUdhariReceipt(tx, {
        refId: extra.id,
        date: extra.businessDate,
        userId: user.id,
        mode,
        principalPaise: 0n,
        interestPaise: 0n,
        advancePaise: remaining,
      });
      return extra;
    });

    await writeAuditLog({
      userId: user.id,
      action: 'COLLECT_CUSTOMER_CREDIT',
      entity: 'Payment',
      entityId: payment.id,
      after: {
        customerId,
        customerName: cust.name,
        collectedRupees: amt,
        paymentMode,
      },
    });

    return NextResponse.json({
      ok: true,
      message: `Successfully collected ₹${amt.toLocaleString('en-IN')}`,
      paymentId: payment.id,
      data: receipts,
    });
  } catch (error: any) {
    if (error?.name === 'UdhariError') return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
    console.error('Record credit payment error:', error);
    return NextResponse.json({ ok: false, error: 'Failed to record credit payment' }, { status: 500 });
  }
}

export const POST = guard('PAYMENT_TAKE', handlePOST, { once: true });
