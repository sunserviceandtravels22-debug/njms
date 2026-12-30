import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { paiseToRupees } from '@/domain/money';
import { mgToGrams } from '@/domain/weight';
import { guard } from '@/server/guard';
import { writeAuditLog } from '@/server/audit';

import { findActiveVendorHolds } from '@/server/services/girviCompliance';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    // 1. Fetch loans with active handoverState or status REDEEMED
    const pendingHandoverLoans = await db.girviLoan.findMany({
      where: {
        OR: [
          { handoverState: { in: ['PAID_AWAITING_RELEASE', 'READY_TO_HAND_OVER'] } },
          { status: 'REDEEMED', handoverState: { not: 'SETTLED' } },
        ],
      },
      include: {
        customer: true,
        items: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 40,
    });

    // 2. Also fetch recent settled handovers for the completed lane
    const recentlySettled = await db.girviLoan.findMany({
      where: {
        handoverState: 'SETTLED',
      },
      include: {
        customer: true,
        items: true,
      },
      orderBy: { handedOverAt: 'desc' },
      take: 10,
    });

    // 3. Overdue / maturing reminders (due in next 7 days or already past due)
    const sevenDaysFromNow = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const overdueLoans = await db.girviLoan.findMany({
      where: {
        status: { in: ['ACTIVE', 'PARTIAL', 'OVERDUE'] },
        dueDate: { lte: sevenDaysFromNow },
      },
      include: { customer: true },
      orderBy: { dueDate: 'asc' },
      take: 15,
    });

    const formattedReminders = overdueLoans.map((ol) => {
      const isPast = ol.dueDate ? ol.dueDate.getTime() < Date.now() : false;
      const daysDiff = ol.dueDate ? Math.round((ol.dueDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24)) : 0;
      return {
        id: ol.id,
        loanNo: ol.loanNo,
        customerName: ol.customer?.name || 'Customer',
        customerPhone: ol.customer?.phone || '',
        dueDate: ol.dueDate ? ol.dueDate.toISOString().split('T')[0] : null,
        principalRupees: paiseToRupees(ol.principalPaise),
        isPast,
        daysText: isPast ? `Overdue by ${Math.abs(daysDiff)}d` : `Due in ${daysDiff}d`,
      };
    });

    const formatCard = (loan: any) => {
      const msWaiting = Date.now() - (loan.settledAt ? loan.settledAt.getTime() : loan.createdAt.getTime());
      const hoursWaiting = Math.floor(msWaiting / (1000 * 60 * 60));

      let waitingColor = 'text-emerald-700 bg-emerald-50 border-emerald-200';
      if (hoursWaiting >= 24) {
        waitingColor = 'text-rose-700 bg-rose-50 border-rose-200';
      } else if (hoursWaiting >= 2) {
        waitingColor = 'text-amber-700 bg-amber-50 border-amber-200';
      }

      const totalNetMg = loan.items?.reduce((sum: number, it: any) => sum + (it.netWeightMg || 0), 0) || 0;
      const unreleasedCount = loan.items?.filter((it: any) => !it.isReleased).length || 0;

      return {
        id: loan.id,
        girviId: loan.id,
        loanNo: loan.loanNo,
        // A paid loan with nothing recorded is still waiting to be fetched
        state: loan.handoverState === 'ACTIVE' ? 'PAID_AWAITING_RELEASE' : loan.handoverState,
        collectorName: loan.customer?.name || 'Customer',
        collectorRelation: loan.customer?.relationName ? `${loan.customer.relationType}: ${loan.customer.relationName}` : 'Self',
        customerPhone: loan.customer?.phone || '',
        totalNetWeightGrams: mgToGrams(totalNetMg),
        ornamentsCount: loan.items?.length || 0,
        unreleasedCount,
        hoursWaiting,
        waitingColor,
        settledAt: loan.settledAt ? loan.settledAt.toISOString() : null,
        handedOverAt: loan.handedOverAt ? loan.handedOverAt.toISOString() : null,
      };
    };

    return NextResponse.json({
      ok: true,
      pending: pendingHandoverLoans.map(formatCard),
      settled: recentlySettled.map(formatCard),
      reminders: formattedReminders,
    });
  } catch (error: any) {
    console.error('Delivery queue error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Delivery queue fetch error' },
      { status: 500 }
    );
  }
}

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { loanId, newState } = body; // 'READY_TO_HAND_OVER' | 'SETTLED'

    if (!loanId || !newState) {
      return NextResponse.json({ ok: false, error: 'Missing loanId or newState' }, { status: 400 });
    }

    if (newState !== 'READY_TO_HAND_OVER' && newState !== 'SETTLED') {
      return NextResponse.json({ ok: false, error: 'Unknown hand-over step' }, { status: 400 });
    }
    const loan = await db.girviLoan.findUnique({ where: { id: loanId } });
    if (!loan) return NextResponse.json({ ok: false, error: 'Girvi loan not found' }, { status: 404 });
    if (loan.status !== 'REDEEMED') {
      return NextResponse.json({ ok: false, error: 'Ornaments can be handed back only after the loan is paid off' }, { status: 409 });
    }
    if (loan.handoverState === 'SETTLED') {
      return NextResponse.json({ ok: false, error: 'These ornaments were already handed back' }, { status: 409 });
    }
    const holds = await findActiveVendorHolds(loanId);
    if (holds.length) {
      return NextResponse.json({ ok: false, error: `The ornaments are still with a vendor (${holds.map((h) => h.repledgeLoanNo).join(', ')})` }, { status: 409 });
    }

    const now = new Date();
    const updated = await db.girviLoan.update({
      where: { id: loanId },
      data: {
        handoverState: newState,
        handedOverAt: newState === 'SETTLED' ? now : undefined,
        handedOverById: newState === 'SETTLED' ? user.id : undefined,
      },
    });

    if (newState === 'SETTLED') {
      await db.girviItem.updateMany({
        where: { girviLoanId: loanId, isReleased: false },
        data: { isReleased: true, releasedAt: now, locationId: null },
      });
    }

    await writeAuditLog({ userId: user.id, action: 'GIRVI_HANDOVER_STATE', entity: 'GirviLoan', entityId: updated.id, after: { state: updated.handoverState, loanNo: updated.loanNo } });
    return NextResponse.json({ ok: true, data: updated });
  } catch (error: any) {
    console.error('Delivery queue update error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Delivery queue update error' },
      { status: 500 }
    );
  }
}

export const POST = guard('GIRVI_RELEASE', handlePOST);
