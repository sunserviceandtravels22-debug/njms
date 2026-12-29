import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { writeAuditLog } from '@/server/audit';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

async function handlePUT(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const existing = await db.tradePartner.findUnique({ where: { id: params.id } });
    if (!existing) {
      return NextResponse.json({ ok: false, error: 'Partner not found' }, { status: 404 });
    }

    const body = await req.json();
    const updated = await db.tradePartner.update({
      where: { id: params.id },
      data: {
        name: body.name !== undefined ? String(body.name).trim() || existing.name : existing.name,
        phone: body.phone !== undefined ? String(body.phone || '').trim() || null : existing.phone,
        city: body.city !== undefined ? String(body.city || '').trim() || null : existing.city,
        gstin: body.gstin !== undefined ? String(body.gstin || '').trim() || null : existing.gstin,
        actualPurityPct:
          body.actualPurityPct !== undefined ? Number(body.actualPurityPct) : existing.actualPurityPct,
        billedTouchPct:
          body.billedTouchPct !== undefined ? Number(body.billedTouchPct) : existing.billedTouchPct,
        silverActualPct:
          body.silverActualPct !== undefined ? Number(body.silverActualPct) : existing.silverActualPct,
        silverBilledTouchPct:
          body.silverBilledTouchPct !== undefined
            ? Number(body.silverBilledTouchPct)
            : existing.silverBilledTouchPct,
        returnWindowDays:
          body.returnWindowDays !== undefined
            ? Math.max(1, parseInt(body.returnWindowDays, 10) || 15)
            : existing.returnWindowDays,
        defaultRatePerMonthPct:
          body.defaultRatePerMonthPct !== undefined
            ? Number(body.defaultRatePerMonthPct)
            : existing.defaultRatePerMonthPct,
        compoundingMode:
          body.compoundingMode !== undefined ? String(body.compoundingMode) : existing.compoundingMode,
        defaultLtvPct:
          body.defaultLtvPct !== undefined ? Number(body.defaultLtvPct) : existing.defaultLtvPct,
        minMonths:
          body.minMonths !== undefined
            ? Math.max(1, parseInt(body.minMonths, 10) || 1)
            : existing.minMonths,
        noticeDays:
          body.noticeDays !== undefined
            ? Math.max(0, parseInt(body.noticeDays, 10) || 0)
            : existing.noticeDays,
        notes: body.notes !== undefined ? String(body.notes || '').trim() || null : existing.notes,
        active: body.active !== undefined ? Boolean(body.active) : existing.active,
      },
    });

    await writeAuditLog({
      userId: user.id,
      action: 'UPDATE_TRADE_PARTNER',
      entity: 'TradePartner',
      entityId: updated.id,
      after: { name: updated.name, partnerType: updated.partnerType },
    });

    return NextResponse.json({
      ok: true,
      data: {
        ...updated,
        actualPurityPct: Number(updated.actualPurityPct),
        billedTouchPct: Number(updated.billedTouchPct),
        silverActualPct: Number(updated.silverActualPct),
        silverBilledTouchPct: Number(updated.silverBilledTouchPct),
        defaultRatePerMonthPct: Number(updated.defaultRatePerMonthPct),
        defaultLtvPct: Number(updated.defaultLtvPct),
      },
    });
  } catch (error: any) {
    console.error('Update partner error:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Failed to update partner' }, { status: 500 });
  }
}

async function handleDELETE(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    await db.tradePartner.update({
      where: { id: params.id },
      data: { active: false },
    });

    return NextResponse.json({ ok: true });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message || 'Failed to deactivate partner' }, { status: 500 });
  }
}

export const PUT = guard('MASTERS_WRITE', handlePUT);
export const DELETE = guard('MASTERS_WRITE', handleDELETE);
