import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { writeAuditLog } from '@/server/audit';
import { db } from '@/server/db';
import { GirviStatus, Direction, PayRefType, FlowKind, PayMode } from '@prisma/client';
import { rupeesToPaise, paiseToRupees } from '@/domain/money';
import { PostingRules } from '@/server/services/postingRules';
import { parsePurityToPctAndPpt } from '@/domain/girvi/girviValuation';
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
      include: { customer: true, items: true },
    });

    if (!loan) {
      return NextResponse.json({ ok: false, error: 'Girvi loan not found' }, { status: 404 });
    }

    if (loan.status === GirviStatus.REDEEMED) {
      return NextResponse.json({ ok: false, error: 'Loan is already redeemed and closed' }, { status: 400 });
    }

    // M2/M3 Hard Block: Cannot redeem/release while items are held by an external Vendor
    const vendorHolds = await findActiveVendorHolds(loan.id);
    if (vendorHolds.length > 0) {
      return NextResponse.json(
        {
          ok: false,
          code: 'WITH_VENDOR',
          error: `Items are currently pledged with Vendor (${vendorHolds.map((h) => `${h.vendorId} · Lot ${h.repledgeLoanNo}`).join(', ')}). Request return in Vendor Girvi Waiting Queue and verify receipt before customer waapsi.`,
          vendorHolds,
        },
        { status: 409 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const {
      interestPaidRupees = 0,
      paymentMode = 'CASH',
      redemptionDate,
      notes,
    } = body;

    const principalPaise = loan.principalPaise;
    const interestPaise = rupeesToPaise(parseFloat(interestPaidRupees) || 0);
    const totalPaise = principalPaise + interestPaise;

    let mode: PayMode = PayMode.CASH;
    const pm = (paymentMode || 'CASH').toUpperCase();
    if (pm === 'UPI') mode = PayMode.UPI;
    else if (pm === 'BANK') mode = PayMode.BANK;

    const policy = await getGirviPolicySettings();
    const cashOverLimit = mode === PayMode.CASH && totalPaise >= policy.cashLimitPaise;
    if (cashOverLimit && policy.strictCashBlock && !body.cashExceptionNote?.trim()) {
      return NextResponse.json(
        {
          ok: false,
          code: 'CASH_LIMIT_EXCEEDED',
          error: `Income-tax s.185/188 alert: Cash repayment ₹${paiseToRupees(totalPaise).toLocaleString('en-IN')} exceeds ₹${paiseToRupees(policy.cashLimitPaise).toLocaleString('en-IN')}. Collect via Bank/UPI or add CA exception note.`,
        },
        { status: 400 }
      );
    }

    const rDate = redemptionDate ? new Date(redemptionDate) : new Date();

    const [updatedLoan] = await db.$transaction(async (tx) => {
      // 1. Mark loan as REDEEMED and queued for physical counter handover
      const l = await tx.girviLoan.update({
        where: { id: params.id },
        data: {
          status: GirviStatus.REDEEMED,
          handoverState: 'PAID_AWAITING_RELEASE',
          settledAt: rDate,
          notes: notes ? `${loan.notes || ''} [Redeemed on ${rDate.toISOString().split('T')[0]}: ${notes}]`.trim() : loan.notes,
        },
      });

      // 1b. Close open tranches
      await tx.girviTranche.updateMany({
        where: { girviId: loan.id, status: 'OPEN' },
        data: { status: 'CLOSED', closedAt: rDate, principalOpenPaise: 0n },
      });

      // 2. Mark ornaments released from Vault custody
      await tx.girviItem.updateMany({
        where: { girviLoanId: params.id },
        data: { locationId: null },
      });

      // 2b. Add to Delivery Queue for customer handover tracking
      await tx.partialReleaseBatch.create({
        data: {
          girviId: loan.id,
          batchNo: `REL-${loan.loanNo}`,
          articleIdsJson: loan.items.map((it: any) => it.id),
          state: 'PAID_AWAITING_RELEASE',
          collectorName: loan.customer?.name || 'Customer',
          collectorRelation: loan.customer?.relationName ? `${loan.customer.relationType}: ${loan.customer.relationName}` : 'Self',
          minPrincipalToPayPaise: BigInt(0),
        },
      }).catch(() => {});

      // 3. Post Principal Receipt in Cashbook Payment Ledger
      await tx.payment.create({
        data: {
          businessDate: rDate,
          refType: PayRefType.GIRVI,
          refId: loan.loanNo,
          direction: Direction.IN,
          flowKind: FlowKind.GIRVI_PRINCIPAL_IN,
          mode,
          amountPaise: principalPaise,
          createdById: user.id,
        },
      });

      // 4. Post Interest Receipt in Cashbook Payment Ledger (if interest > 0)
      if (interestPaise > BigInt(0)) {
        await tx.payment.create({
          data: {
            businessDate: rDate,
            refType: PayRefType.GIRVI,
            refId: loan.loanNo,
            direction: Direction.IN,
            flowKind: FlowKind.GIRVI_INTEREST_IN,
            mode,
            amountPaise: interestPaise,
            createdById: user.id,
          },
        });
      }

      // 5. Post 5-Ledger Protocol Metal Exit (HELD_FOR_OTHERS -> RELEASED)
      const releasedCollateral = (loan.items || []).map((it: any) => {
        const metalKind = it.metal === 'SILVER' ? 'SILVER' as const : 'GOLD' as const;
        const parsedPurity = parsePurityToPctAndPpt(it.purity, metalKind);
        const netMg = it.netWeightMg || Math.max(0, (it.grossWeightMg || 0) - (it.stoneWeightMg || 0));
        const fineWeightMg = Math.round((netMg * parsedPurity.purityPpt) / 1000);
        return {
          metal: metalKind,
          purityPpt: parsedPurity.purityPpt,
          grossWeightMg: it.grossWeightMg || netMg,
          fineWeightMg,
        };
      });

      await PostingRules.postGirviRedeem(tx, {
        loanId: loan.id,
        businessDate: rDate,
        items: releasedCollateral,
        receivedPaise: totalPaise,
        byUserId: user.id,
      });

      // 6. Balanced Double-Entry GL (Dr Cash/Bank/UPI = total; Cr Girvi Principal 1006 + Cr Interest Income 3003)
      const glLines: Array<{ accountCode: string; debitPaise: bigint; creditPaise: bigint }> = [
        { accountCode: glAccountForPayMode(mode), debitPaise: totalPaise, creditPaise: 0n },
        { accountCode: '1006', debitPaise: 0n, creditPaise: principalPaise },
      ];
      if (interestPaise > 0n) {
        glLines.push({ accountCode: '3003', debitPaise: 0n, creditPaise: interestPaise });
      }
      await GlPostingService.postJournalEntry(tx, {
        journalDate: rDate,
        refType: 'GIRVI_REDEEM',
        refId: loan.loanNo,
        narration: `Girvi full redemption #${loan.loanNo} (Principal ₹${paiseToRupees(principalPaise)} + Interest ₹${paiseToRupees(interestPaise)})`,
        createdById: user.id,
        lines: glLines,
      });

      await writeLog({
        module: 'GIRVI',
        entityType: 'GIRVI_LOAN',
        entityId: loan.id,
        action: 'GIRVI_REDEEMED',
        after: { loanNo: loan.loanNo, principalPaise: principalPaise.toString(), interestPaise: interestPaise.toString() },
        userId: user.id,
        tx,
      });

      return [l];
    });

    await writeAuditLog({
      userId: user.id,
      action: 'REDEEM_GIRVI_LOAN',
      entity: 'GirviLoan',
      entityId: loan.id,
      after: {
        loanNo: loan.loanNo,
        principalPaid: paiseToRupees(principalPaise),
        interestPaid: parseFloat(interestPaidRupees) || 0,
        totalSettled: paiseToRupees(totalPaise),
        customerName: loan.customer?.name,
        cashOverLimit,
      },
    });

    return NextResponse.json({
      ok: true,
      warning: cashOverLimit
        ? `Note: Cash repayment ₹${paiseToRupees(totalPaise).toLocaleString('en-IN')} exceeds ₹${paiseToRupees(policy.cashLimitPaise).toLocaleString('en-IN')} (Income-tax s.185/188).`
        : undefined,
      message: `Girvi loan ${loan.loanNo} successfully redeemed! Ornaments queued for customer handover.`,
      data: {
        id: updatedLoan.id,
        loanNo: updatedLoan.loanNo,
        status: updatedLoan.status,
      },
    });
  } catch (error: any) {
    console.error('Redeem girvi loan error:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Failed to redeem loan' }, { status: 500 });
  }
}
