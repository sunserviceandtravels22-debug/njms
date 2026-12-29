// Implements: FR-CRD-04 | Screen: S-40 | Doc: docs/plans/2026-12-29-part8-udhari-khata.md §4
// Money received against one udhari account.
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { safeJsonResponse } from '@/lib/json';
import { guard } from '@/server/guard';
import { hasCapability } from '@/server/permissions';
import { runInTransaction } from '@/server/services/accounting';
import { receivePayment } from '@/server/services/udhariPayments';
import { paiseFrom, roundOffPaise, udhariFailure } from '@/server/services/udhariRequest';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const agreed = body.agreedInterestRupees !== undefined || body.agreedPrincipalRupees !== undefined;
    const limit = await roundOffPaise();

    const result = await runInTransaction((tx) =>
      receivePayment(tx, {
        creditId: params.id,
        userId: user.id,
        isOwner: hasCapability(user.role, 'UDHARI_OWNER'),
        roundOffPaise: limit,
        choice: agreed ? 'CUSTOM_SPLIT' : body.allocationOrder || 'INTEREST_FIRST',
        amountPaise: body.amountPaise ? BigInt(body.amountPaise) : paiseFrom(body.amountRupees),
        interestPaise: paiseFrom(body.agreedInterestRupees),
        principalPaise: paiseFrom(body.agreedPrincipalRupees),
        waivePaise: paiseFrom(body.waivedInterestRupees),
        date: body.paymentDate,
        mode: body.paymentMode,
        chequeNo: body.chequeNo,
        settlementNote: body.settlementNote,
        notes: body.notes,
        fundAccountId: body.fundAccountId,
      }),
    );

    const rs = (p: bigint) => `₹${(Number(p) / 100).toLocaleString('en-IN')}`;
    const { split } = result;
    return safeJsonResponse({
      ok: true,
      message: `Received ${rs(split.receivedPaise)}${split.advancePaise > 0n ? `, of which ${rs(split.advancePaise)} is kept as advance` : ''}${
        split.waivedPaise > 0n ? `; ${rs(split.waivedPaise)} interest waived` : ''
      }`,
      data: result,
    });
  } catch (error) {
    return udhariFailure(error, 'Could not save the payment');
  }
}

export const POST = guard('PAYMENT_TAKE', handlePOST, { once: true });
