import { todayInIndia } from '@/domain/dates';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { GirviStatus } from '@prisma/client';
import { rupeesToPaise } from '@/domain/money';
import { girviAccount } from '@/server/services/girviAccount';
import { findActiveVendorHolds } from '@/server/services/girviCompliance';
import { PostingRules } from '@/server/services/postingRules';
import { PinGate } from '@/server/auth/pinGate';
import { parsePurityToPctAndPpt } from '@/domain/girvi/girviValuation';
import { GirviError, payModeOf, receiveGirviMoney } from '@/server/services/girviReceipts';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest, { params }: { params: { id: string } }) {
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

    if (loan.status === GirviStatus.REDEEMED || loan.status === GirviStatus.FORFEITED) {
      return NextResponse.json({ ok: false, error: `Loan is already ${loan.status.toLowerCase()}` }, { status: 400 });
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
      interestPaidRupees,
      paymentMode = 'CASH',
      redemptionDate,
      notes,
      ownerPin,
    } = body;

    const principalPaise = loan.principalPaise;
    // Interest due is worked out here; anything less than it is recorded as a discount.
    const settleOn = redemptionDate ? new Date(redemptionDate) : new Date(todayInIndia());
    const { interestDuePaise } = await girviAccount(loan, settleOn);
    const given = parseFloat(interestPaidRupees);
    const interestPaise = Number.isFinite(given) ? rupeesToPaise(Math.max(0, given)) : interestDuePaise;
    const discountPaise = interestDuePaise > interestPaise ? interestDuePaise - interestPaise : 0n;
    const totalPaise = principalPaise + interestPaise;

    // Anyone but the owner needs a PIN to take less interest than is due
    if (discountPaise > 0n && user.role !== 'OWNER') {
      const pinResult = await PinGate.authorize({ currentUser: user as any, requiredTier: 'MANAGER', pin: ownerPin });
      if (!pinResult.authorized) {
        return NextResponse.json({ ok: false, error: pinResult.error || 'PIN required for a discount' }, { status: 403 });
      }
    }

    const rDate = settleOn;
    const result = await db.$transaction(async (tx) => {
      const receipt = await receiveGirviMoney(tx, {
        loan,
        principalPaise,
        interestPaise,
        interestDuePaise,
        discountPaise,
        mode: payModeOf(paymentMode),
        date: rDate,
        userId: user.id,
        note: notes,
      });

      // Ornaments stay where they are until they are handed back
      const held = loan.items.filter((it) => !it.isReleased);
      await tx.partialReleaseBatch.create({
        data: {
          girviId: loan.id,
          batchNo: `REL-${receipt.receiptNo}`,
          articleIdsJson: held.map((it) => it.id),
          state: 'PAID_AWAITING_RELEASE',
          collectorName: loan.customer?.name || 'Customer',
        },
      });

      await PostingRules.postGirviRedeem(tx, {
        loanId: loan.id,
        businessDate: rDate,
        items: held.map((it) => {
          const metal = it.metal === 'SILVER' ? ('SILVER' as const) : ('GOLD' as const);
          const purityPpt = parsePurityToPctAndPpt(it.purity, metal).purityPpt;
          return { metal, purityPpt, grossWeightMg: it.grossWeightMg, fineWeightMg: Math.round((it.netWeightMg * purityPpt) / 1000) };
        }),
        receivedPaise: principalPaise + interestPaise,
        byUserId: user.id,
      });
      return receipt;
    });

    return NextResponse.json({
      ok: true,
      message: `Receipt ${result.receiptNo}: ${loan.loanNo} is paid off. Hand the ornaments back and record it.`,
      data: { id: loan.id, loanNo: loan.loanNo, receiptNo: result.receiptNo, status: result.loan.status },
    });
  } catch (error: any) {
    if (error instanceof GirviError) return NextResponse.json({ ok: false, error: error.message }, { status: error.status });
    console.error('Redeem girvi loan error:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Failed to redeem loan' }, { status: 500 });
  }
}

export const POST = guard('GIRVI_RELEASE', handlePOST, { once: true });
