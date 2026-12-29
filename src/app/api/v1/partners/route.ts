import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { writeAuditLog } from '@/server/audit';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

function serializePartner(p: any) {
  return {
    id: p.id,
    partnerType: p.partnerType,
    name: p.name,
    phone: p.phone || '',
    city: p.city || '',
    gstin: p.gstin || '',
    actualPurityPct: Number(p.actualPurityPct),
    billedTouchPct: Number(p.billedTouchPct),
    silverActualPct: Number(p.silverActualPct),
    silverBilledTouchPct: Number(p.silverBilledTouchPct),
    returnWindowDays: p.returnWindowDays,
    defaultRatePerMonthPct: Number(p.defaultRatePerMonthPct),
    compoundingMode: p.compoundingMode,
    defaultLtvPct: Number(p.defaultLtvPct),
    minMonths: p.minMonths,
    noticeDays: p.noticeDays,
    notes: p.notes || '',
    active: p.active,
    createdAt: p.createdAt.toISOString(),
  };
}

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const partnerType = searchParams.get('type'); // WHOLESALER | GIRVI_VENDOR
    const includeInactive = searchParams.get('all') === '1';

    const whereClause: any = {};
    if (partnerType) whereClause.partnerType = partnerType.toUpperCase();
    if (!includeInactive) whereClause.active = true;

    const partners = await db.tradePartner.findMany({
      where: whereClause,
      orderBy: [{ name: 'asc' }],
    });

    return NextResponse.json({
      ok: true,
      data: partners.map(serializePartner),
    });
  } catch (error: any) {
    console.error('Fetch partners error:', error);
    return NextResponse.json({ ok: false, error: 'Failed to load partners' }, { status: 500 });
  }
}

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const {
      partnerType = 'WHOLESALER',
      name,
      phone,
      city,
      gstin,
      actualPurityPct = 75,
      billedTouchPct = 82,
      silverActualPct = 80,
      silverBilledTouchPct = 85,
      returnWindowDays = 15,
      defaultRatePerMonthPct = 1.25,
      compoundingMode = 'COMPOUND_YEARLY',
      defaultLtvPct = 65,
      minMonths = 1,
      noticeDays = 7,
      notes,
    } = body;

    if (!name || !name.trim()) {
      return NextResponse.json({ ok: false, error: 'Partner name is required' }, { status: 400 });
    }

    const type = partnerType === 'GIRVI_VENDOR' ? 'GIRVI_VENDOR' : 'WHOLESALER';

    const created = await db.tradePartner.create({
      data: {
        partnerType: type,
        name: name.trim(),
        phone: phone?.trim() || null,
        city: city?.trim() || null,
        gstin: gstin?.trim() || null,
        actualPurityPct: Number(actualPurityPct) || 75,
        billedTouchPct: Number(billedTouchPct) || 82,
        silverActualPct: Number(silverActualPct) || 80,
        silverBilledTouchPct: Number(silverBilledTouchPct) || 85,
        returnWindowDays: Math.max(1, parseInt(returnWindowDays, 10) || 15),
        defaultRatePerMonthPct: Number(defaultRatePerMonthPct) || 1.25,
        compoundingMode: compoundingMode || 'COMPOUND_YEARLY',
        defaultLtvPct: Number(defaultLtvPct) || 65,
        minMonths: Math.max(1, parseInt(minMonths, 10) || 1),
        noticeDays: Math.max(0, parseInt(noticeDays, 10) || 7),
        notes: notes?.trim() || null,
      },
    });

    await writeAuditLog({
      userId: user.id,
      action: 'CREATE_TRADE_PARTNER',
      entity: 'TradePartner',
      entityId: created.id,
      after: { name: created.name, partnerType: created.partnerType },
    });

    return NextResponse.json({ ok: true, data: serializePartner(created) });
  } catch (error: any) {
    console.error('Create partner error:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Failed to save partner' }, { status: 500 });
  }
}

export const POST = guard('MASTERS_WRITE', handlePOST);
