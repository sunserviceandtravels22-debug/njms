import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { writeLog } from '@/server/services/activityLog';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

/**
 * M4 (SAL-04): Non-posting Sales Estimates (Quotes).
 * Estimates do NOT alter stock, metal ledgers, cashbook, or GL accounts until converted in POS.
 */
export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const rows = await db.draft.findMany({
      where: { formType: 'SALE_ESTIMATE' },
      orderBy: { updatedAt: 'desc' },
      take: 50,
    });

    const estimates = rows.map((r) => {
      let parsed: Record<string, any> = {};
      try {
        parsed = JSON.parse(r.payload);
      } catch {
        parsed = {};
      }
      return {
        id: r.id,
        estimateNo: r.formKey,
        updatedAt: r.updatedAt.toISOString(),
        expiresAt: r.expiresAt.toISOString(),
        ...parsed,
      };
    });

    return NextResponse.json({ ok: true, data: estimates });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message || 'Failed to fetch estimates' }, { status: 500 });
  }
}

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { customerName = 'Walk-in Customer', customerPhone = '', items = [], totalRupees = 0, validDays = 7, notes = '' } = body;

    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ ok: false, error: 'At least one item is required for an estimate' }, { status: 400 });
    }

    const year = new Date().getFullYear();
    const counter = await db.counter.upsert({
      where: { key: `sale_estimate_${year}` },
      update: { nextValue: { increment: 1 } },
      create: { key: `sale_estimate_${year}`, nextValue: 2 },
    });
    const estimateNo = `QT-${year}-${String(counter.nextValue - 1).padStart(4, '0')}`;

    const expiresAt = new Date(Date.now() + Math.max(1, Number(validDays)) * 24 * 60 * 60 * 1000);
    const payload = JSON.stringify({
      estimateNo,
      customerName,
      customerPhone,
      items,
      totalRupees,
      notes,
      status: 'OPEN',
      createdAt: new Date().toISOString(),
    });

    const draft = await db.draft.create({
      data: {
        userId: user.id,
        deviceId: 'POS-COUNTER',
        formType: 'SALE_ESTIMATE',
        formKey: estimateNo,
        payload,
        expiresAt,
      },
    });

    await writeLog({
      module: 'SALES',
      entityType: 'SALE_ESTIMATE',
      entityId: draft.id,
      action: 'ESTIMATE_CREATED',
      after: { estimateNo, customerName, totalRupees },
      userId: user.id,
      tx: db,
    });

    return NextResponse.json({
      ok: true,
      message: `Estimate ${estimateNo} saved cleanly (non-posting, stock unaffected).`,
      data: { id: draft.id, estimateNo },
    });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message || 'Failed to save estimate' }, { status: 500 });
  }
}

async function handleDELETE(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ ok: false, error: 'Estimate id is required' }, { status: 400 });

    await db.draft.deleteMany({ where: { id, formType: 'SALE_ESTIMATE' } });
    return NextResponse.json({ ok: true });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message || 'Failed to delete estimate' }, { status: 500 });
  }
}

export const POST = guard('SALE_READ_WRITE', handlePOST);
export const DELETE = guard('SALE_READ_WRITE', handleDELETE);
