import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { PinGate } from '@/server/auth/pinGate';
import { GlPostingService } from '@/server/services/glPosting';
import { writeLog } from '@/server/services/activityLog';
import { paiseToRupees } from '@/domain/money';
import { CreditStatus } from '@prisma/client';
import { todayInIndia } from '@/domain/dates';
import { lockedCredit, UdhariError } from '@/server/services/udhariPayments';
import { udhariFailure } from '@/server/services/udhariRequest';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { reason, ownerPin } = body;

    if (!reason?.trim()) {
      return NextResponse.json({ ok: false, error: 'Write-off reason is required' }, { status: 400 });
    }

    const pinRes = await PinGate.authorize({
      currentUser: user as any,
      requiredTier: 'OWNER',
      pin: ownerPin,
    });
    if (!pinRes.authorized) {
      return NextResponse.json({ ok: false, error: pinRes.error || 'Owner PIN is required to write off Udhari' }, { status: 403 });
    }

    const exists = await db.customerCredit.findUnique({ where: { id: params.id }, select: { id: true } });
    if (!exists) return NextResponse.json({ ok: false, error: 'Credit account not found' }, { status: 404 });

    const today = todayInIndia();
    const now = new Date(today);
    let creditNo = '';
    let outstanding = 0n;

    await db.$transaction(async (tx) => {
      const credit = await lockedCredit(tx, params.id);
      if (credit.status === CreditStatus.CLOSED || credit.status === CreditStatus.WRITTEN_OFF) {
        throw new UdhariError(`Credit is already ${credit.status}`);
      }
      creditNo = creditNo;
      outstanding = credit.outstandingPrincipalPaise;
      await tx.customerCredit.update({
        where: { id: credit.id },
        data: {
          status: CreditStatus.WRITTEN_OFF,
          outstandingPrincipalPaise: 0n,
          writtenOffAt: now,
          writtenOffPaise: outstanding,
          notes: `${credit.notes || ''} [WRITTEN_OFF ${today}: ${reason.trim()}]`.trim(),
        },
      });

      if (outstanding > 0n) {
        await GlPostingService.postJournalEntry(tx, {
          journalDate: now,
          refType: 'UDHARI_WRITEOFF',
          refId: creditNo,
          narration: `Bad debt write-off #${creditNo}: ${reason.trim()}`,
          createdById: user.id,
          lines: [
            { accountCode: '4002', debitPaise: outstanding, creditPaise: 0n },
            { accountCode: '1005', debitPaise: 0n, creditPaise: outstanding },
          ],
        });
      }

      await writeLog({
        module: 'UDHARI',
        entityType: 'CUSTOMER_CREDIT',
        entityId: params.id,
        action: 'UDHARI_WRITTEN_OFF',
        pinUsedBy: pinRes.authorizedByUserId,
        reasonText: reason.trim(),
        after: {
          creditNo,
          writtenOffRupees: paiseToRupees(outstanding),
        },
        userId: user.id,
        tx,
      });
    });

    return NextResponse.json({
      ok: true,
      message: `Udhari #${creditNo} (₹${paiseToRupees(outstanding).toLocaleString('en-IN')}) written off.`,
    });
  } catch (error) {
    return udhariFailure(error, 'Could not write off the udhari');
  }
}

export const POST = guard('REVERSE_WRITE_OFF', handlePOST, { once: true });
