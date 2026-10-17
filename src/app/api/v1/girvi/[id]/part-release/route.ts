import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { writeAuditLog } from '@/server/audit';
import { db } from '@/server/db';
import { Direction, FlowKind, GirviStatus, PayMode, PayRefType } from '@prisma/client';
import { paiseToRupees, rupeesToPaise } from '@/domain/money';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const loan = await db.girviLoan.findUnique({
      where: { id: params.id },
      include: {
        items: { include: { location: true } },
        customer: true,
      },
    });

    if (!loan) {
      return NextResponse.json({ ok: false, error: 'Girvi loan not found' }, { status: 404 });
    }

    if (loan.status === 'REDEEMED' || loan.status === 'FORFEITED') {
      return NextResponse.json(
        { ok: false, error: `Loan is already ${loan.status}` },
        { status: 400 }
      );
    }

    const body = await req.json();
    const {
      itemIds = [],
      principalPaidRupees = 0,
      interestPaidRupees = 0,
      paymentMode = 'CASH',
      releaseDate = new Date().toISOString(),
      notes,
    } = body;

    if (!itemIds || !Array.isArray(itemIds) || itemIds.length === 0) {
      return NextResponse.json(
        { ok: false, error: 'Select at least one ornament to release' },
        { status: 400 }
      );
    }

    const unreleasedItems = loan.items.filter((i) => !i.isReleased);
    const validItemsToRelease = unreleasedItems.filter((i) => itemIds.includes(i.id));

    if (validItemsToRelease.length === 0) {
      return NextResponse.json(
        { ok: false, error: 'None of the selected items are currently in custody for this loan' },
        { status: 400 }
      );
    }

    const remainingItems = unreleasedItems.filter((i) => !itemIds.includes(i.id));

    // Financial reconciliation
    const principalPaidPaise = rupeesToPaise(parseFloat(principalPaidRupees) || 0);
    const interestPaidPaise = rupeesToPaise(parseFloat(interestPaidRupees) || 0);

    const newPrincipalPaise =
      loan.principalPaise > principalPaidPaise ? loan.principalPaise - principalPaidPaise : 0n;

    // LTV (Loan-To-Value) Verification on remaining collateral
    const latestSnapshot = await db.rateSnapshot.findFirst({
      orderBy: { effectiveAt: 'desc' },
    });
    const gold24PaisePerGram = latestSnapshot?.gold24Paise ?? BigInt(750_000);
    const silverPaisePerGram = latestSnapshot?.silver999Paise ?? BigInt(90_000);

    let remainingCollateralMarketValuePaise = 0n;
    for (const item of remainingItems) {
      const isGold = item.metal === 'GOLD';
      const baseRate = isGold ? gold24PaisePerGram : silverPaisePerGram;
      const purityMultiplier = item.purity.includes('18K')
        ? 0.75
        : item.purity.includes('14K')
        ? 0.585
        : item.purity.includes('24K')
        ? 1.0
        : 0.916; // default 22K
      const itemValuation =
        (BigInt(item.netWeightMg) * baseRate * BigInt(Math.round(purityMultiplier * 1000))) /
        BigInt(1_000_000);
      remainingCollateralMarketValuePaise += itemValuation;
    }

    // Conservative Sarafa LTV: 50% max lendable value
    const remainingLendableValuePaise = (remainingCollateralMarketValuePaise * 50n) / 100n;

    const isLastRelease = remainingItems.length === 0;

    // Guard: Cannot release last items if principal is still outstanding
    if (isLastRelease && newPrincipalPaise > 0n) {
      return NextResponse.json(
        {
          ok: false,
          error: `Cannot release all ornaments while outstanding principal is ₹${paiseToRupees(
            newPrincipalPaise
          ).toLocaleString('en-IN')}. Please collect full balance.`,
        },
        { status: 400 }
      );
    }

    // Guard: Remaining collateral must cover remaining principal
    if (remainingItems.length > 0 && newPrincipalPaise > remainingLendableValuePaise) {
      return NextResponse.json(
        {
          ok: false,
          error: `Remaining collateral lendable value (₹${paiseToRupees(
            remainingLendableValuePaise
          ).toLocaleString(
            'en-IN'
          )}) is insufficient to cover outstanding principal of ₹${paiseToRupees(
            newPrincipalPaise
          ).toLocaleString('en-IN')}. Please collect higher principal payment first.`,
        },
        { status: 400 }
      );
    }

    const newBatchId = `REL-${loan.loanNo}-${Date.now().toString().slice(-4)}`;
    const isFullSettlement = isLastRelease && newPrincipalPaise === 0n;
    const newStatus: GirviStatus = isFullSettlement ? GirviStatus.REDEEMED : GirviStatus.ACTIVE;
    const newHandoverState = isFullSettlement ? 'PAID_AWAITING_RELEASE' : 'ACTIVE';
    const relDate = new Date(releaseDate);

    const payModeEnum =
      paymentMode === 'UPI' ? PayMode.UPI : paymentMode === 'BANK' ? PayMode.BANK : PayMode.CASH;

    await db.$transaction(async (tx) => {
      // 1. Mark items released
      for (const item of validItemsToRelease) {
        await tx.girviItem.update({
          where: { id: item.id },
          data: {
            isReleased: true,
            releasedAt: relDate,
            releasedBatchId: newBatchId,
            locationId: null,
          },
        });
      }

      // 2. Update GirviLoan principal and status
      await tx.girviLoan.update({
        where: { id: loan.id },
        data: {
          principalPaise: newPrincipalPaise,
          status: newStatus,
          handoverState: newHandoverState,
          settledAt: isFullSettlement ? relDate : undefined,
        },
      });

      // 3. Post principal payment if received
      if (principalPaidPaise > 0n) {
        await tx.payment.create({
          data: {
            businessDate: relDate,
            refType: PayRefType.GIRVI,
            refId: loan.loanNo,
            direction: Direction.IN,
            flowKind: FlowKind.GIRVI_PRINCIPAL_IN,
            mode: payModeEnum,
            amountPaise: principalPaidPaise,
            createdById: user.id,
          },
        });
      }

      // 4. Post interest payment if received
      if (interestPaidPaise > 0n) {
        await tx.payment.create({
          data: {
            businessDate: relDate,
            refType: PayRefType.GIRVI,
            refId: loan.loanNo,
            direction: Direction.IN,
            flowKind: FlowKind.GIRVI_INTEREST_IN,
            mode: payModeEnum,
            amountPaise: interestPaidPaise,
            createdById: user.id,
          },
        });
      }

      // 5. Record CustodyMovement
      await tx.custodyMovement.create({
        data: {
          girviId: loan.id,
          itemIds: itemIds,
          fromLocationId: validItemsToRelease[0]?.locationId || null,
          toLocationId: 'CUSTOMER_RELEASED',
          businessDate: relDate,
          reasonCode: isLastRelease ? 'FINAL_RELEASE' : 'PART_RELEASE',
          refType: 'GIRVI',
          refId: loan.loanNo,
          byUserId: user.id,
          note: notes || `Released batch ${newBatchId}`,
        },
      });
    });

    await writeAuditLog({
      userId: user.id,
      action: isLastRelease ? 'FINAL_RELEASE_GIRVI' : 'PARTIAL_RELEASE_GIRVI',
      entity: 'GirviLoan',
      entityId: loan.id,
      after: {
        loanNo: loan.loanNo,
        releasedItemsCount: validItemsToRelease.length,
        remainingItemsCount: remainingItems.length,
        principalPaidRupees: parseFloat(principalPaidRupees) || 0,
        newOutstandingPrincipalRupees: paiseToRupees(newPrincipalPaise),
        newStatus,
        newHandoverState,
      },
    });

    return NextResponse.json({
      ok: true,
      message: isLastRelease
        ? 'Final release completed! Loan has been fully settled and packet queued for handover.'
        : `${validItemsToRelease.length} ornament(s) released. Collateral LTV check verified.`,
      data: {
        batchId: newBatchId,
        releasedCount: validItemsToRelease.length,
        remainingCount: remainingItems.length,
        remainingPrincipalRupees: paiseToRupees(newPrincipalPaise),
        remainingLendableRupees: paiseToRupees(remainingLendableValuePaise),
        newStatus,
        newHandoverState,
      },
    });
  } catch (error: any) {
    console.error('Part-release error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to process release' },
      { status: 500 }
    );
  }
}
