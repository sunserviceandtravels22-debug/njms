import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser, verifyPin } from '@/server/auth';
import { writeAuditLog } from '@/server/audit';
import { db } from '@/server/db';
import { rupeesToPaise } from '@/domain/money';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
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

    // Role-based Security Gate: STAFF require a verified Manager/Owner PIN
    let approvedByUserId = user.id;
    if (user.role === 'STAFF') {
      if (!managerPin) {
        return NextResponse.json(
          { ok: false, error: 'Manager PIN is required for interest waiver' },
          { status: 403 }
        );
      }

      // Find an active Manager or Owner to verify PIN
      const managers = await db.user.findMany({
        where: {
          role: { in: ['OWNER', 'MANAGER'] },
          active: true,
        },
      });

      let pinValid = false;
      for (const mgr of managers) {
        if (await verifyPin(mgr.id, managerPin)) {
          pinValid = true;
          approvedByUserId = mgr.id;
          break;
        }
      }

      if (!pinValid) {
        return NextResponse.json(
          { ok: false, error: 'Invalid Manager PIN. Authorization rejected.' },
          { status: 403 }
        );
      }
    } else if (managerPin) {
      // If manager/owner provided PIN, verify it
      const isValid = await verifyPin(user.id, managerPin);
      if (!isValid) {
        return NextResponse.json(
          { ok: false, error: 'Invalid PIN' },
          { status: 403 }
        );
      }
    }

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
