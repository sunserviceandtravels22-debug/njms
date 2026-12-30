// Implements: FR-GIR-15 | Screen: S-52 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §5
// Paying the borrower what an auction fetched above what was owed.
import { NextRequest, NextResponse } from 'next/server';
import { Direction, FlowKind, PayRefType } from '@prisma/client';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { guard } from '@/server/guard';
import { todayInIndia } from '@/domain/dates';
import { GlPostingService } from '@/server/services/glPosting';
import { glAccountForPayMode } from '@/server/services/girviCompliance';
import { payModeOf } from '@/server/services/girviReceipts';
import { writeLog } from '@/server/services/activityLog';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    const body = await req.json().catch(() => ({}));

    const loan = await db.girviLoan.findUnique({ where: { id: params.id }, select: { id: true, loanNo: true } });
    const auction = loan && (await db.girviLiquidationEvent.findUnique({ where: { loanId: loan.id }, include: { surplus: true } }));
    const surplus = auction?.surplus;
    if (!loan || !auction || !surplus) return NextResponse.json({ ok: false, error: 'No surplus is owed on this loan' }, { status: 404 });
    if (surplus.status !== 'UNCLAIMED') return NextResponse.json({ ok: false, error: 'This surplus was already paid' }, { status: 409 });

    const mode = payModeOf(body.paymentMode);
    const date = new Date(todayInIndia());
    await db.$transaction(async (tx) => {
      // Only one payout: the row is claimed before money is recorded
      const claimed = await tx.surplusPayable.updateMany({ where: { id: surplus.id, status: 'UNCLAIMED' }, data: { status: 'PAID', paidAt: new Date() } });
      if (claimed.count !== 1) throw new Error('This surplus was already paid');
      const payment = await tx.payment.create({
        data: { businessDate: date, refType: PayRefType.GIRVI, refId: loan.loanNo, direction: Direction.OUT, flowKind: FlowKind.REFUND, mode, amountPaise: surplus.surplusPaise, note: `${auction.liquidationNo} · Surplus paid to borrower`, createdById: user.id },
      });
      await tx.surplusPayable.update({ where: { id: surplus.id }, data: { paymentRef: payment.id } });
      await GlPostingService.postJournalEntry(tx, {
        journalDate: date,
        refType: 'GIRVI_SURPLUS_PAID',
        refId: auction.liquidationNo,
        narration: `Auction surplus paid on girvi ${loan.loanNo}`,
        createdById: user.id,
        lines: [
          { accountCode: '2008', debitPaise: surplus.surplusPaise, creditPaise: 0n },
          { accountCode: glAccountForPayMode(mode), debitPaise: 0n, creditPaise: surplus.surplusPaise },
        ],
      });
      await writeLog({ tx, userId: user.id, module: 'GIRVI', entityType: 'GIRVI_LOAN', entityId: loan.id, action: 'AUCTION_SURPLUS_PAID', after: { loanNo: loan.loanNo, amount: Number(surplus.surplusPaise) / 100 } });
    });

    return NextResponse.json({ ok: true, message: `₹${(Number(surplus.surplusPaise) / 100).toLocaleString('en-IN')} paid to the borrower` });
  } catch (error: any) {
    console.error('Auction surplus payout error:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Could not record the payment' }, { status: 500 });
  }
}

export const POST = guard('PAYMENT_TAKE', handlePOST, { once: true });
