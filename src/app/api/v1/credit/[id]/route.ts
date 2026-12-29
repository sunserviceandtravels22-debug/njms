import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { writeAuditLog } from '@/server/audit';
import { safeJsonResponse } from '@/lib/json';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

/**
 * PATCH /api/v1/credit/[id] — Customize per-transaction Khata interest & due terms anytime
 */
async function handlePATCH(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const existing = await db.customerCredit.findUnique({ where: { id: params.id } });
    if (!existing) {
      return NextResponse.json({ ok: false, error: 'Khata record not found' }, { status: 404 });
    }

    const body = await req.json();
    const {
      chargeInterestIfOverdue,
      ratePerMonthPct,
      compoundingMode,
      interestStartTrigger,
      customInterestStartDate,
      promiseDate,
      gracePeriodDays,
      notes,
    } = body;

    const trigger = interestStartTrigger || existing.interestStartTrigger;
    const derivedPolicy =
      trigger === 'FROM_SALE_DATE'
        ? 'IMMEDIATE_MONTHLY_INTEREST'
        : trigger === 'RETROACTIVE_FROM_SALE_DATE'
        ? 'RETROACTIVE_FROM_SALE_DATE'
        : 'INTEREST_FREE_IF_ON_TIME';

    const updated = await db.customerCredit.update({
      where: { id: params.id },
      data: {
        chargeInterestIfOverdue:
          chargeInterestIfOverdue !== undefined
            ? Boolean(chargeInterestIfOverdue)
            : existing.chargeInterestIfOverdue,
        ratePerMonthPct:
          ratePerMonthPct !== undefined
            ? Math.max(0, Number(ratePerMonthPct) || 0)
            : existing.ratePerMonthPct,
        compoundingMode: compoundingMode || existing.compoundingMode,
        interestStartTrigger: trigger,
        interestPolicy: derivedPolicy,
        customInterestStartDate:
          customInterestStartDate !== undefined
            ? customInterestStartDate
              ? new Date(customInterestStartDate)
              : null
            : existing.customInterestStartDate,
        promiseDate: promiseDate ? new Date(promiseDate) : existing.promiseDate,
        gracePeriodDays:
          gracePeriodDays !== undefined
            ? Math.max(0, parseInt(gracePeriodDays, 10) || 0)
            : existing.gracePeriodDays,
        notes: notes !== undefined ? String(notes || '').trim() || null : existing.notes,
      },
    });

    await writeAuditLog({
      userId: user.id,
      action: 'UPDATE_KHATA_TERMS',
      entity: 'CustomerCredit',
      entityId: updated.id,
      before: {
        chargeInterestIfOverdue: existing.chargeInterestIfOverdue,
        ratePerMonthPct: Number(existing.ratePerMonthPct),
        compoundingMode: existing.compoundingMode,
        interestStartTrigger: existing.interestStartTrigger,
      },
      after: {
        chargeInterestIfOverdue: updated.chargeInterestIfOverdue,
        ratePerMonthPct: Number(updated.ratePerMonthPct),
        compoundingMode: updated.compoundingMode,
        interestStartTrigger: updated.interestStartTrigger,
      },
    });

    return safeJsonResponse({ ok: true, data: updated });
  } catch (error: any) {
    console.error('Update Khata terms error:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Failed to update Khata terms' }, { status: 500 });
  }
}

export const PATCH = guard('PAYMENT_TAKE', handlePATCH);
