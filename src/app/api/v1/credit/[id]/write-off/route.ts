import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { PinGate } from '@/server/auth/pinGate';
import { GlPostingService } from '@/server/services/glPosting';
import { writeLog } from '@/server/services/activityLog';
import { paiseToRupees } from '@/domain/money';
import { CreditStatus } from '@prisma/client';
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

    const credit = await db.customerCredit.findUnique({ where: { id: params.id } });
    if (!credit) return NextResponse.json({ ok: false, error: 'Credit account not found' }, { status: 404 });
    if (credit.status === CreditStatus.CLOSED || credit.status === CreditStatus.WRITTEN_OFF) {
      return NextResponse.json({ ok: false, error: `Credit is already ${credit.status}` }, { status: 400 });
    }

    const outstanding = credit.outstandingPrincipalPaise;
    const now = new Date();

    await db.$transaction(async (tx) => {
      await tx.customerCredit.update({
        where: { id: credit.id },
        data: {
          status: CreditStatus.WRITTEN_OFF,
          outstandingPrincipalPaise: 0n,
          notes: `${credit.notes || ''} [WRITTEN_OFF ${now.toISOString().split('T')[0]}: ${reason.trim()}]`.trim(),
        },
      });

      if (outstanding > 0n) {
        await GlPostingService.postJournalEntry(tx, {
          journalDate: now,
          refType: 'UDHARI_WRITEOFF',
          refId: credit.creditNo,
          narration: `Bad debt write-off #${credit.creditNo}: ${reason.trim()}`,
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
        entityId: credit.id,
        action: 'UDHARI_WRITTEN_OFF',
        pinUsedBy: pinRes.authorizedByUserId,
        reasonText: reason.trim(),
        after: {
          creditNo: credit.creditNo,
          writtenOffRupees: paiseToRupees(outstanding),
        },
        userId: user.id,
        tx,
      });
    });

    return NextResponse.json({
      ok: true,
      message: `Udhari #${credit.creditNo} (₹${paiseToRupees(outstanding).toLocaleString('en-IN')}) written off.`,
    });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message || 'Failed to write off credit' }, { status: 500 });
  }
}

export const POST = guard('REVERSE_WRITE_OFF', handlePOST, { once: true });
