import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { writeAuditLog } from '@/server/audit';
import { db } from '@/server/db';
import { rupeesToPaise } from '@/domain/money';
import { PinGate } from '@/server/auth/pinGate';
import { writeLog } from '@/server/services/activityLog';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const loan = await db.girviLoan.findUnique({
      where: { id: params.id },
      include: { customer: true },
    });

    if (!loan) {
      return NextResponse.json({ ok: false, error: 'Girvi loan not found' }, { status: 404 });
    }

    const body = await req.json();
    const { waivedInterestRupees, reason = 'Customer negotiated waiver', managerPin } = body;

    const waiverAmt = parseFloat(waivedInterestRupees);
    if (!waiverAmt || waiverAmt <= 0) {
      return NextResponse.json(
        { ok: false, error: 'Waiver amount in Rupees (₹) must be greater than zero' },
        { status: 400 }
      );
    }

    // Role-based Security Gate: Interest waiver requires OWNER PIN authorization
    const pinResult = await PinGate.authorize({
      currentUser: user as any,
      requiredTier: 'OWNER',
      pin: managerPin,
    });
    if (!pinResult.authorized) {
      return NextResponse.json(
        { ok: false, error: pinResult.error || 'Owner Authorization PIN is required for interest waiver.' },
        { status: 403 }
      );
    }
    const approvedByUserId = pinResult.authorizedByUserId || user.id;

    const waivedPaise = rupeesToPaise(waiverAmt);
    const now = new Date();

    // Record into GirviInterestLedger
    const ledgerEntry = await db.girviInterestLedger.create({
      data: {
        girviId: loan.id,
        periodStart: loan.date,
        periodEnd: now,
        openingPrincipalPaise: loan.principalPaise,
        interestMode: loan.interestMode,
        ratePerMonthPct: loan.interestRatePerMonthPct,
        accruedInterestPaise: 0n,
        paidInterestPaise: 0n,
        waivedInterestPaise: waivedPaise,
        waivedByUserId: approvedByUserId,
        waivedReason: reason?.trim(),
        closingPrincipalPaise: loan.principalPaise,
      },
    });

    await writeLog({
      module: 'GIRVI',
      entityType: 'GIRVI_INTEREST_LEDGER',
      entityId: ledgerEntry.id,
      action: 'WAIVE_GIRVI_INTEREST',
      pinUsedBy: approvedByUserId,
      reasonText: reason?.trim(),
      after: {
        loanNo: loan.loanNo,
        waivedInterestRupees: waiverAmt,
      },
      userId: user.id,
      tx: db,
    });

    await writeAuditLog({
      userId: user.id,
      action: 'WAIVE_GIRVI_INTEREST',
      entity: 'GirviInterestLedger',
      entityId: ledgerEntry.id,
      after: {
        loanNo: loan.loanNo,
        customerName: loan.customer.name,
        waivedInterestRupees: waiverAmt,
        approvedByUserId,
        reason,
      },
    });

    return NextResponse.json({
      ok: true,
      message: `Interest discount of ₹${waiverAmt.toLocaleString('en-IN')} approved and recorded.`,
      data: {
        ledgerId: ledgerEntry.id,
        waivedInterestRupees: waiverAmt,
        approvedByUserId,
      },
    });
  } catch (error: any) {
    console.error('Waive interest error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to process interest waiver' },
      { status: 500 }
    );
  }
}

export const POST = guard('GIRVI_RELEASE', handlePOST, { once: true });
