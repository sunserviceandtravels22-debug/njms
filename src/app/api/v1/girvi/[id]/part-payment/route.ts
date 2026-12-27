import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { writeAuditLog } from '@/server/audit';
import { db } from '@/server/db';
import { GirviStatus, Direction, PayRefType, FlowKind, PayMode } from '@prisma/client';
import { rupeesToPaise, paiseToRupees } from '@/domain/money';
import { findActiveVendorHolds, getGirviPolicySettings, glAccountForPayMode } from '@/server/services/girviCompliance';
import { GlPostingService } from '@/server/services/glPosting';
import { writeLog } from '@/server/services/activityLog';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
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

    if (loan.status === GirviStatus.REDEEMED) {
      return NextResponse.json({ ok: false, error: 'Cannot make payments on a redeemed loan' }, { status: 400 });
    }

    const body = await req.json();
    const {
      principalPaidRupees = 0,
      interestPaidRupees = 0,
      totalPaidRupees,
      accruedInterestRupees = 0,
      allocationOrder = 'INTEREST_FIRST',
      paymentMode = 'CASH',
      paymentDate,
      notes,
    } = body;

    let pPaid = parseFloat(principalPaidRupees) || 0;
    let iPaid = parseFloat(interestPaidRupees) || 0;

    // Support unified counter payment entry split automatically by INTEREST_FIRST or PRINCIPAL_FIRST
    if (totalPaidRupees !== undefined && totalPaidRupees !== null && pPaid === 0 && iPaid === 0) {
      const lump = Math.max(0, parseFloat(totalPaidRupees) || 0);
      const dueInt = Math.max(0, parseFloat(accruedInterestRupees) || 0);
      if (allocationOrder === 'PRINCIPAL_FIRST') {
        const principalCap = paiseToRupees(loan.principalPaise);
        pPaid = Math.min(lump, principalCap);
        iPaid = Math.max(0, Math.round((lump - pPaid) * 100) / 100);
      } else {
        iPaid = Math.min(lump, dueInt > 0 ? dueInt : lump);
        pPaid = Math.max(0, Math.round((lump - iPaid) * 100) / 100);
      }
    }

    const totalPaid = Math.round((pPaid + iPaid) * 100) / 100;

    if (totalPaid <= 0) {
      return NextResponse.json({ ok: false, error: 'Payment amount must be greater than zero' }, { status: 400 });
    }

    const pPaidPaise = rupeesToPaise(pPaid);
    const iPaidPaise = rupeesToPaise(iPaid);
    const totalPaidPaise = pPaidPaise + iPaidPaise;

    let newPrincipalPaise = loan.principalPaise - pPaidPaise;
    if (newPrincipalPaise < BigInt(0)) newPrincipalPaise = BigInt(0);

    // Block zeroing out full principal if collateral is still held by Vendor
    if (newPrincipalPaise === 0n) {
      const vendorHolds = await findActiveVendorHolds(loan.id);
      if (vendorHolds.length > 0) {
        return NextResponse.json(
          {
            ok: false,
            code: 'WITH_VENDOR',
            error: `Cannot close final principal while ornaments are with Vendor (${vendorHolds.map((h) => h.repledgeLoanNo).join(', ')}). Log Waiting Queue recall or accept interest-only / partial amount.`,
            vendorHolds,
          },
          { status: 409 }
        );
      }
    }

    let newStatus: GirviStatus = loan.status;
    if (newPrincipalPaise === BigInt(0)) {
      newStatus = GirviStatus.REDEEMED;
    } else {
      newStatus = GirviStatus.PARTIAL;
    }

    let mode: PayMode = PayMode.CASH;
    const pm = (paymentMode || 'CASH').toUpperCase();
    if (pm === 'UPI') mode = PayMode.UPI;
    else if (pm === 'BANK') mode = PayMode.BANK;

    const policy = await getGirviPolicySettings();
    const cashOverLimit = mode === PayMode.CASH && totalPaidPaise >= policy.cashLimitPaise;

    const payDate = paymentDate ? new Date(paymentDate) : new Date();

    const [updatedLoan] = await db.$transaction(async (tx) => {
      // 1. Update loan principal & status
      const updated = await tx.girviLoan.update({
        where: { id: params.id },
        data: {
          principalPaise: newPrincipalPaise,
          status: newStatus,
          handoverState: newStatus === GirviStatus.REDEEMED ? 'PAID_AWAITING_RELEASE' : loan.handoverState,
          settledAt: newStatus === GirviStatus.REDEEMED ? payDate : undefined,
          notes: notes ? `${loan.notes || ''} [Part-payment ₹${totalPaid} on ${payDate.toISOString().split('T')[0]}: ${notes}]`.trim() : loan.notes,
        },
      });

      // 1b. Update open GirviTranche proportionally / FIFO
      const openTranches = await tx.girviTranche.findMany({
        where: { girviId: loan.id, status: 'OPEN' },
        orderBy: { seqNo: 'asc' },
      });
      let remainingReduce = pPaidPaise;
      for (const tr of openTranches) {
        if (remainingReduce <= 0n) break;
        const deduct = remainingReduce >= tr.principalOpenPaise ? tr.principalOpenPaise : remainingReduce;
        const nextOpen = tr.principalOpenPaise - deduct;
        await tx.girviTranche.update({
          where: { id: tr.id },
          data: {
            principalOpenPaise: nextOpen,
            status: nextOpen === 0n ? 'CLOSED' : 'OPEN',
            closedAt: nextOpen === 0n ? payDate : null,
          },
        });
        remainingReduce -= deduct;
      }

      // 2. Post Principal payment if > 0
      let primaryPaymentId: string | null = null;
      if (pPaidPaise > BigInt(0)) {
        const pPay = await tx.payment.create({
          data: {
            businessDate: payDate,
            refType: PayRefType.GIRVI,
            refId: loan.loanNo,
            direction: Direction.IN,
            flowKind: FlowKind.GIRVI_PRINCIPAL_IN,
            mode,
            amountPaise: pPaidPaise,
            createdById: user.id,
          },
        });
        primaryPaymentId = pPay.id;
      }

      // 3. Post Interest payment if > 0
      if (iPaidPaise > BigInt(0)) {
        const iPay = await tx.payment.create({
          data: {
            businessDate: payDate,
            refType: PayRefType.GIRVI,
            refId: loan.loanNo,
            direction: Direction.IN,
            flowKind: FlowKind.GIRVI_INTEREST_IN,
            mode,
            amountPaise: iPaidPaise,
            createdById: user.id,
          },
        });
        if (!primaryPaymentId) primaryPaymentId = iPay.id;

        await tx.girviInterestLedger.create({
          data: {
            girviId: loan.id,
            periodStart: loan.date,
            periodEnd: payDate,
            openingPrincipalPaise: loan.principalPaise,
            interestMode: loan.interestMode,
            ratePerMonthPct: loan.interestRatePerMonthPct,
            accruedInterestPaise: iPaidPaise,
            paidInterestPaise: iPaidPaise,
            closingPrincipalPaise: newPrincipalPaise,
            paymentId: iPay.id,
          },
        });
      }

      if (primaryPaymentId) {
        await tx.paymentAllocation.create({
          data: {
            paymentId: primaryPaymentId,
            girviId: loan.id,
            trancheId: openTranches[0]?.id || null,
            interestPaise: iPaidPaise,
            principalPaise: pPaidPaise,
          },
        });
      }

      // 4. Balanced GL entry
      const glLines: Array<{ accountCode: string; debitPaise: bigint; creditPaise: bigint }> = [
        { accountCode: glAccountForPayMode(mode), debitPaise: totalPaidPaise, creditPaise: 0n },
      ];
      if (pPaidPaise > 0n) glLines.push({ accountCode: '1006', debitPaise: 0n, creditPaise: pPaidPaise });
      if (iPaidPaise > 0n) glLines.push({ accountCode: '3003', debitPaise: 0n, creditPaise: iPaidPaise });

      await GlPostingService.postJournalEntry(tx, {
        journalDate: payDate,
        refType: 'GIRVI_PAYMENT',
        refId: loan.loanNo,
        narration: `Girvi receipt #${loan.loanNo} (Principal ₹${pPaid}, Interest ₹${iPaid})`,
        createdById: user.id,
        lines: glLines,
      });

      await writeLog({
        module: 'GIRVI',
        entityType: 'GIRVI_LOAN',
        entityId: loan.id,
        action: 'GIRVI_PART_PAYMENT',
        after: {
          loanNo: loan.loanNo,
          principalPaid: pPaid,
          interestPaid: iPaid,
          remainingPrincipal: paiseToRupees(newPrincipalPaise),
          allocationOrder,
        },
        userId: user.id,
        tx,
      });

      return [updated];
    });

    await writeAuditLog({
      userId: user.id,
      action: 'PARTIAL_PAYMENT_GIRVI',
      entity: 'GirviLoan',
      entityId: loan.id,
      after: {
        loanNo: loan.loanNo,
        principalPaid: pPaid,
        interestPaid: iPaid,
        remainingPrincipal: paiseToRupees(newPrincipalPaise),
        newStatus,
      },
    });

    return NextResponse.json({
      ok: true,
      warning: cashOverLimit
        ? `Note: Cash receipt ₹${totalPaid.toLocaleString('en-IN')} exceeds ₹${paiseToRupees(policy.cashLimitPaise).toLocaleString('en-IN')} (Income-tax s.185/188).`
        : undefined,
      message: `Partial payment of ₹${totalPaid} recorded successfully.`,
      data: {
        id: updatedLoan.id,
        loanNo: updatedLoan.loanNo,
        principalPaidRupees: pPaid,
        interestPaidRupees: iPaid,
        remainingPrincipalRupees: paiseToRupees(newPrincipalPaise),
        status: updatedLoan.status,
      },
    });
  } catch (error: any) {
    console.error('Part-payment girvi error:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Failed to process partial payment' }, { status: 500 });
  }
}
