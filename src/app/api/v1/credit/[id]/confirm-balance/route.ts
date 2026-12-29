import { todayInIndia } from '@/domain/dates';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { writeLog } from '@/server/services/activityLog';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

/**
 * M5 (UDH-02): Log signed Balance Confirmation / Acknowledgment of Debt
 * Resets the 3-year Indian Limitation Act recovery clock from the confirmation date.
 */
async function handlePOST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { confirmedDate, mode = 'SIGNED_SLIP', note = '' } = body;

    const credit = await db.customerCredit.findUnique({ where: { id: params.id } });
    if (!credit) return NextResponse.json({ ok: false, error: 'Credit account not found' }, { status: 404 });

    const cDate = confirmedDate ? new Date(confirmedDate) : new Date(todayInIndia());
    const dateStr = cDate.toISOString().split('T')[0];

    await db.$transaction(async (tx) => {
      await tx.customerCredit.update({
        where: { id: credit.id },
        data: {
          notes: `${credit.notes || ''} [BalanceConfirmed ${dateStr} via ${mode}]`.trim(),
        },
      });

      await writeLog({
        module: 'UDHARI',
        entityType: 'CUSTOMER_CREDIT',
        entityId: credit.id,
        action: 'UDHARI_BALANCE_CONFIRMED',
        after: {
          creditNo: credit.creditNo,
          confirmedDate: dateStr,
          mode,
          note,
        },
        userId: user.id,
        tx,
      });
    });

    return NextResponse.json({
      ok: true,
      message: `Signed balance confirmation logged for ${dateStr}. 3-year Limitation Act clock refreshed.`,
    });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message || 'Failed to log confirmation' }, { status: 500 });
  }
}

export const POST = guard('PAYMENT_TAKE', handlePOST);
