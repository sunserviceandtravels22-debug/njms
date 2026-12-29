import { todayInIndia } from '@/domain/dates';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { safeJsonResponse } from '@/lib/json';
import { Direction, PayRefType, FlowKind, PayMode, GirviStatus, Role } from '@prisma/client';
import { PinGate } from '@/server/auth/pinGate';
import { GlPostingService } from '@/server/services/glPosting';
import { writeLog } from '@/server/services/activityLog';
import { guard } from '@/server/guard';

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

    const grossMg = loan.items.reduce((acc, it) => acc + (it.grossWeightMg || 0), 0);
    const netMg = loan.items.reduce((acc, it) => acc + (it.netWeightMg || 0), 0);

    const recovered = BigInt(recoveredPaise || 0);
    if (recovered <= 0n) {
      return NextResponse.json({ ok: false, error: 'Valid recovered auction amount is required' }, { status: 400 });
    }

    const principal = loan.principalPaise;
    const noticeCost = BigInt(noticeCostPaise || 0);

    // Compute accrued interest or use standard 0
    const interest = 0n;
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
          auctionDate: auctionDate ? new Date(auctionDate) : new Date(),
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

      // Post recovered funds to Cashbook
      await tx.payment.create({
        data: {
          businessDate: new Date(todayInIndia()),
          refType: PayRefType.GIRVI,
          refId: loan.loanNo,
          direction: Direction.IN,
          flowKind: FlowKind.GIRVI_PRINCIPAL_IN,
          mode: PayMode.CASH,
          amountPaise: recovered,
          createdById: user.id,
        },
      });

      // Post double-entry GL journal
      // Debit: Cash in Hand (1001) = recovered
      // Credit: Girvi Principal Receivable (1006) = principal
      // Credit: Girvi Interest Income (3003) = interest (if > 0)
      // Credit: Shop Operating Expenses Recovery (4006) = noticeCost (if > 0)
      // Credit: Surplus Payable to Borrowers (2008) = surplus (if > 0)
      // Debit: Discounts & Write-Offs (4002) = deficit (if > 0)
      try {
        const glLines = [
          { accountCode: '1001', debitPaise: recovered, creditPaise: 0n },
          { accountCode: '1006', debitPaise: 0n, creditPaise: principal },
        ];

        if (interest > 0n) {
          glLines.push({ accountCode: '3003', debitPaise: 0n, creditPaise: interest });
        }
        if (noticeCost > 0n) {
          glLines.push({ accountCode: '4006', debitPaise: 0n, creditPaise: noticeCost });
        }
        if (surplus > 0n) {
          glLines.push({ accountCode: '2008', debitPaise: 0n, creditPaise: surplus });
        }
        if (deficit > 0n) {
          glLines.push({ accountCode: '4002', debitPaise: deficit, creditPaise: 0n });
        }

        await GlPostingService.postJournalEntry(tx, {
          journalDate: new Date(todayInIndia()),
          refType: 'GIRVI_LIQUIDATION',
          refId: liq.liquidationNo,
          narration: `Auction liquidation of Girvi Loan #${loan.loanNo} - Buyer: ${buyerName || 'Open Market'}`,
          createdById: user.id,
          lines: glLines,
        });
      } catch (glErr) {
        console.warn('GL Posting for Girvi Liquidation skipped or warned:', glErr);
      }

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
