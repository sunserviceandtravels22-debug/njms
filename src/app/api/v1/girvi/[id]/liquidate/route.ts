import { todayInIndia } from '@/domain/dates';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { safeJsonResponse } from '@/lib/json';
import { Direction, PayRefType, FlowKind, GirviStatus, Role } from '@prisma/client';
import { PinGate } from '@/server/auth/pinGate';
import { GlPostingService } from '@/server/services/glPosting';
import { writeLog } from '@/server/services/activityLog';
import { guard } from '@/server/guard';
import { girviAccount } from '@/server/services/girviAccount';
import { findActiveVendorHolds, glAccountForPayMode } from '@/server/services/girviCompliance';
import { payModeOf } from '@/server/services/girviReceipts';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const {
      recoveredPaise,
      noticeCostPaise = 0,
      buyerName,
      auctionDate,
      pin,
      paymentMode = 'CASH',
    } = body;

    // Dual-control Owner PIN gate check
    if (user.role !== Role.OWNER && user.role !== Role.MANAGER) {
      return NextResponse.json(
        { ok: false, error: 'Forbidden: Collateral forfeiture requires OWNER or MANAGER privileges' },
        { status: 403 }
      );
    }

    // The Owner PIN is always needed to sell a customer's pledge
    const pinResult = await PinGate.authorize({ currentUser: user as any, requiredTier: 'OWNER', pin });
    if (!pinResult.authorized) {
      return NextResponse.json({ ok: false, error: pinResult.error || 'Owner PIN required' }, { status: 403 });
    }

    const loan = await db.girviLoan.findUnique({
      where: { id: params.id },
      include: { customer: true, items: true },
    });

    if (!loan) return NextResponse.json({ ok: false, error: 'Girvi loan not found' }, { status: 404 });
    if (loan.status === GirviStatus.REDEEMED) return NextResponse.json({ ok: false, error: 'Loan is already redeemed' }, { status: 400 });
    if (loan.status === GirviStatus.FORFEITED) return NextResponse.json({ ok: false, error: 'Loan has already been auctioned/forfeited' }, { status: 400 });

    const holds = await findActiveVendorHolds(loan.id);
    if (holds.length) {
      return NextResponse.json({ ok: false, error: `The ornaments are with a vendor (${holds.map((h) => h.repledgeLoanNo).join(', ')}). Get the packet back before auctioning.` }, { status: 409 });
    }
    const soldOn = String(auctionDate || todayInIndia()).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(soldOn) || soldOn > todayInIndia()) {
      return NextResponse.json({ ok: false, error: 'Enter the date of the auction' }, { status: 400 });
    }
    const held = loan.items.filter((it) => !it.isReleased);

    const grossMg = held.reduce((acc, it) => acc + (it.grossWeightMg || 0), 0);
    const netMg = held.reduce((acc, it) => acc + (it.netWeightMg || 0), 0);

    const recovered = BigInt(recoveredPaise || 0);
    if (recovered <= 0n) {
      return NextResponse.json({ ok: false, error: 'Valid recovered auction amount is required' }, { status: 400 });
    }

    const principal = loan.principalPaise;
    const noticeCost = BigInt(noticeCostPaise || 0);

    // Interest is owed up to the day of the auction, like any other settlement
    const interest = (await girviAccount(loan, new Date(soldOn))).interestDuePaise;
    const totalDue = principal + interest + noticeCost;

    const surplus = recovered > totalDue ? recovered - totalDue : 0n;
    const deficit = totalDue > recovered ? totalDue - recovered : 0n;

    const year = new Date().getFullYear();
    const count = (await (db as any).girviLiquidationEvent?.count().catch(() => 0)) || 0;
    const liquidationNo = `LIQ-${year}-${String(count + 1).padStart(4, '0')}`;

    const result = await db.$transaction(async (tx) => {
      const txClient = tx as any;

      const liq = await txClient.girviLiquidationEvent.create({
        data: {
          liquidationNo,
          loanId: loan.id,
          auctionDate: new Date(soldOn),
          grossWeightMg: grossMg,
          netWeightMg: netMg,
          recoveredPaise: recovered,
          principalPaise: principal,
          interestPaise: interest,
          noticeCostPaise: noticeCost,
          surplusPaise: surplus,
          deficitPaise: deficit,
          buyerName: buyerName || null,
          conductedById: user.id,
        },
      });

      // If surplus remains, route to SurplusPayable escrow account
      if (surplus > 0n && loan.customerId) {
        await txClient.surplusPayable.create({
          data: {
            liquidationId: liq.id,
            customerId: loan.customerId,
            surplusPaise: surplus,
            status: 'UNCLAIMED',
          },
        });
      }

      // Update Girvi Loan status to FORFEITED
      await tx.girviLoan.update({
        where: { id: loan.id },
        data: { status: GirviStatus.FORFEITED },
      });

      // The money received pays costs first, then interest, then principal; the rest is the borrower's
      const mode = payModeOf(paymentMode);
      const least = (x: bigint, y: bigint) => (x < y ? x : y);
      const costPart = least(recovered, noticeCost);
      const interestPart = least(recovered - costPart, interest);
      const principalPart = least(recovered - costPart - interestPart, principal);
      const otherPart = recovered - interestPart - principalPart;
      for (const [flowKind, amountPaise, note] of [
        [FlowKind.GIRVI_PRINCIPAL_IN, principalPart, 'Auction'],
        [FlowKind.GIRVI_INTEREST_IN, interestPart, 'Auction'],
        [FlowKind.OTHER_INCOME, otherPart, 'Auction costs and surplus held for the borrower'],
      ] as const) {
        if (amountPaise <= 0n) continue;
        await tx.payment.create({
          data: { businessDate: new Date(soldOn), refType: PayRefType.GIRVI, refId: loan.loanNo, direction: Direction.IN, flowKind, mode, amountPaise, note: `${liquidationNo} · ${note}`, createdById: user.id },
        });
      }

      await GlPostingService.postJournalEntry(tx, {
        journalDate: new Date(soldOn),
        refType: 'GIRVI_LIQUIDATION',
        refId: liq.liquidationNo,
        narration: `Auction of girvi ${loan.loanNo} to ${buyerName || 'open market'}`,
        createdById: user.id,
        lines: [
          { accountCode: glAccountForPayMode(mode), debitPaise: recovered, creditPaise: 0n },
          { accountCode: '4002', debitPaise: deficit, creditPaise: 0n },
          { accountCode: '1006', debitPaise: 0n, creditPaise: principal },
          { accountCode: '3003', debitPaise: 0n, creditPaise: interest },
          { accountCode: '4006', debitPaise: 0n, creditPaise: noticeCost },
          { accountCode: '2008', debitPaise: 0n, creditPaise: surplus },
        ].filter((line) => line.debitPaise > 0n || line.creditPaise > 0n),
      });

      await writeLog({
        module: 'GIRVI',
        entityType: 'GIRVI_LOAN',
        entityId: loan.id,
        action: 'LOAN_AUCTIONED_LIQUIDATED',
        after: {
          liquidationNo,
          loanNo: loan.loanNo,
          customerName: loan.customer?.name,
          recoveredPaise: recovered.toString(),
          principalPaise: principal.toString(),
          interestPaise: interest.toString(),
          surplusPaise: surplus.toString(),
          deficitPaise: deficit.toString(),
          buyerName,
        },
        userId: user.id,
        tx,
      });

      return liq;
    });

    return safeJsonResponse({ ok: true, data: result });
  } catch (error: any) {
    console.error('Girvi Liquidation Error:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Liquidation failed' }, { status: 500 });
  }
}

export const POST = guard('REVERSE_WRITE_OFF', handlePOST, { once: true });
