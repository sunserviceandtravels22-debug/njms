import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { writeAuditLog } from '@/server/audit';
import { db } from '@/server/db';
import { findActiveVendorHolds } from '@/server/services/girviCompliance';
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
      include: {
        customer: true,
        items: true,
      },
    });

    if (!loan) {
      return NextResponse.json({ ok: false, error: 'Girvi loan not found' }, { status: 404 });
    }

    const body = await req.json().catch(() => ({}));
    const { action = 'DELIVER_TO_CUSTOMER', collectorName, collectorRelation, notes } = body;

    if (loan.status !== 'REDEEMED') {
      return NextResponse.json({ ok: false, error: 'Ornaments can be handed back only after the loan is paid off' }, { status: 409 });
    }
    if (loan.handoverState === 'SETTLED') {
      return NextResponse.json({ ok: false, error: 'These ornaments were already handed back' }, { status: 409 });
    }

    // Hard Block: Never hand over ornaments if still held by external vendor
    const vendorHolds = await findActiveVendorHolds(loan.id);
    if (vendorHolds.length > 0) {
      return NextResponse.json(
        {
          ok: false,
          code: 'WITH_VENDOR',
          error: `Blocked: Ornaments are still with Vendor (${vendorHolds.map((h) => h.repledgeLoanNo).join(', ')}). Receive & verify item return first.`,
          vendorHolds,
        },
        { status: 409 }
      );
    }

    // Supported Handover Transitions:
    // 1. 'BRING_TO_COUNTER': PAID_AWAITING_RELEASE -> READY_TO_HAND_OVER (vault retrieved, waiting for customer)
    // 2. 'DELIVER_TO_CUSTOMER': READY_TO_HAND_OVER or PAID_AWAITING_RELEASE -> SETTLED (physically given to customer)
    let nextHandoverState: string;
    let now = new Date();

    if (action === 'BRING_TO_COUNTER') {
      nextHandoverState = 'READY_TO_HAND_OVER';
    } else if (action === 'DELIVER_TO_CUSTOMER') {
      nextHandoverState = 'SETTLED';
    } else {
      return NextResponse.json(
        { ok: false, error: `Unsupported handover action: ${action}` },
        { status: 400 }
      );
    }

    const updated = await db.girviLoan.update({
      where: { id: loan.id },
      data: {
        handoverState: nextHandoverState,
        handedOverAt: nextHandoverState === 'SETTLED' ? now : undefined,
        handedOverById: nextHandoverState === 'SETTLED' ? user.id : undefined,
      },
    });

    // Also mark any remaining unreleased items as released upon physical delivery
    if (nextHandoverState === 'SETTLED') {
      await db.girviItem.updateMany({
        where: {
          girviLoanId: loan.id,
          isReleased: false,
        },
        data: {
          isReleased: true,
          releasedAt: now,
          locationId: null,
        },
      });
    }

    await writeAuditLog({
      userId: user.id,
      action: `GIRVI_HANDOVER_${action}`,
      entity: 'GirviLoan',
      entityId: loan.id,
      after: {
        loanNo: loan.loanNo,
        action,
        previousState: loan.handoverState,
        nextState: nextHandoverState,
        collectorName: collectorName || loan.customer.name,
        collectorRelation: collectorRelation || 'SELF',
        notes,
      },
    });

    return NextResponse.json({
      ok: true,
      message:
        nextHandoverState === 'READY_TO_HAND_OVER'
          ? 'Packet marked retrieved from vault. Customer handover ready at counter.'
          : 'Packet physically handed over to customer. Contract completed.',
      data: {
        loanId: updated.id,
        loanNo: updated.loanNo,
        handoverState: updated.handoverState,
        handedOverAt: updated.handedOverAt,
      },
    });
  } catch (error: any) {
    console.error('Handover error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to update handover status' },
      { status: 500 }
    );
  }
}

export const POST = guard('GIRVI_RELEASE', handlePOST);
