// Implements: FR-GIR-14 | Screen: S-52 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §4.2 (N27)
// A ticket entered wrongly: money and books are reversed and it stays on record as cancelled.
import { NextRequest, NextResponse } from 'next/server';
import { Direction, GirviStatus, PayRefType } from '@prisma/client';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { guard } from '@/server/guard';
import { PinGate } from '@/server/auth/pinGate';
import { todayInIndia } from '@/domain/dates';
import { PostingRules } from '@/server/services/postingRules';
import { GlPostingService } from '@/server/services/glPosting';
import { parsePurityToPctAndPpt } from '@/domain/girvi/girviValuation';
import { writeLog } from '@/server/services/activityLog';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    const body = await req.json().catch(() => ({}));
    const reason = String(body.reason || '').trim();
    if (!reason) return NextResponse.json({ ok: false, error: 'Say why the ticket is being cancelled' }, { status: 400 });

    const loan = await db.girviLoan.findUnique({ where: { id: params.id }, include: { items: true } });
    if (!loan) return NextResponse.json({ ok: false, error: 'Girvi loan not found' }, { status: 404 });
    if (loan.status !== GirviStatus.ACTIVE) return NextResponse.json({ ok: false, error: 'Only a ticket with nothing done on it can be cancelled' }, { status: 409 });

    // After the day it was made, only the owner may undo it
    const sameDay = loan.createdAt.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) === todayInIndia();
    if (!sameDay && user.role !== 'OWNER') {
      const pin = await PinGate.authorize({ currentUser: user as any, requiredTier: 'OWNER', pin: body.pin });
      if (!pin.authorized) return NextResponse.json({ ok: false, error: pin.error || 'The owner PIN is needed after the day of the ticket' }, { status: 403 });
    }

    const [packets, tranches, payments] = await Promise.all([
      db.repledgeLink.count({ where: { girviId: loan.id, returnedOn: null } }),
      db.girviTranche.count({ where: { girviId: loan.id } }),
      db.payment.findMany({ where: { refType: PayRefType.GIRVI, refId: loan.loanNo } }),
    ]);
    if (packets) return NextResponse.json({ ok: false, error: 'The packet is with a vendor' }, { status: 409 });
    const undone = new Set(payments.map((p) => p.reversedOfId).filter(Boolean));
    const live = payments.filter((p) => !p.reversedOfId && !undone.has(p.id));
    if (tranches > 1 || live.some((p) => p.note?.startsWith('GR-') && p.flowKind === 'GIRVI_PRINCIPAL_IN')) {
      return NextResponse.json({ ok: false, error: 'Money has been taken or added on this ticket. Reverse that first.' }, { status: 409 });
    }

    const today = new Date(todayInIndia());
    await db.$transaction(async (tx) => {
      // The claim: only one cancel can win
      const claimed = await tx.girviLoan.updateMany({ where: { id: loan.id, status: GirviStatus.ACTIVE }, data: { status: GirviStatus.CANCELLED, principalPaise: 0n } });
      if (claimed.count !== 1) throw new Error('This ticket has just changed');
      for (const p of live) {
        await tx.payment.create({
          data: {
            businessDate: today,
            refType: p.refType,
            refId: p.refId,
            direction: p.direction === Direction.OUT ? Direction.IN : Direction.OUT,
            flowKind: p.flowKind,
            mode: p.mode,
            amountPaise: p.amountPaise,
            reversedOfId: p.id,
            note: `Ticket cancelled: ${reason}`.slice(0, 255),
            createdById: user.id,
          },
        });
      }
      await tx.girviTranche.updateMany({ where: { girviId: loan.id }, data: { principalOpenPaise: 0n, status: 'CLOSED', closedAt: today } });
      await tx.girviItem.updateMany({ where: { girviLoanId: loan.id }, data: { isReleased: true, releasedAt: today, locationId: null } });

      // Every accounts entry made for this ticket, turned round
      const journals = await tx.glJournal.findMany({ where: { refId: loan.loanNo }, include: { lines: { include: { account: true } } } });
      for (const journal of journals) {
        await GlPostingService.postJournalEntry(tx, {
          journalDate: today,
          refType: 'GIRVI_CANCEL',
          refId: loan.loanNo,
          narration: `Ticket ${loan.loanNo} cancelled: ${reason}`.slice(0, 190),
          createdById: user.id,
          lines: journal.lines.map((l) => ({ accountCode: l.account.code, debitPaise: l.creditPaise, creditPaise: l.debitPaise })),
        });
      }
      await PostingRules.postGirviRedeem(tx, {
        loanId: loan.id,
        businessDate: today,
        items: loan.items.map((i) => {
          const metal = i.metal === 'SILVER' ? ('SILVER' as const) : ('GOLD' as const);
          const purityPpt = parsePurityToPctAndPpt(i.purity, metal).purityPpt;
          return { metal, purityPpt, grossWeightMg: i.grossWeightMg, fineWeightMg: Math.round((i.netWeightMg * purityPpt) / 1000) };
        }),
        receivedPaise: 0n,
        byUserId: user.id,
      });
      await writeLog({ tx, userId: user.id, module: 'GIRVI', entityType: 'GIRVI_LOAN', entityId: loan.id, action: 'GIRVI_CANCELLED', severity: 'WARN', reasonText: reason, after: { loanNo: loan.loanNo, principal: Number(loan.principalPaise) / 100 } });
    });

    return NextResponse.json({ ok: true, message: `${loan.loanNo} cancelled. Hand the ornaments back.` });
  } catch (error: any) {
    console.error('Cancel girvi error:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Could not cancel. Nothing was changed.' }, { status: 500 });
  }
}

export const POST = guard('REVERSE_WRITE_OFF', handlePOST, { once: true });
