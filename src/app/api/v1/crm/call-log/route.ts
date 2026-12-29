import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { writeAuditLog } from '@/server/audit';
import { db } from '@/server/db';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const customerId = searchParams.get('customerId') || undefined;
    const customOrderId = searchParams.get('customOrderId') || undefined;

    const logs = await db.customerContactLog.findMany({
      where: {
        customerId,
        customOrderId,
      },
      include: {
        customer: { select: { id: true, name: true, phone: true } },
      },
      orderBy: { calledAt: 'desc' },
      take: 50,
    });

    return NextResponse.json({ ok: true, logs });
  } catch (error: any) {
    console.error('Fetch call logs error:', error);
    return NextResponse.json({ ok: false, error: 'Failed to fetch call logs' }, { status: 500 });
  }
}

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const {
      customerId,
      customOrderId,
      phoneDialed,
      callOutcome,
      promisedVisitDate,
      notes,
    } = body;

    if (!customerId) {
      return NextResponse.json({ ok: false, error: 'Customer ID is required' }, { status: 400 });
    }

    if (!callOutcome) {
      return NextResponse.json({ ok: false, error: 'Call outcome is required' }, { status: 400 });
    }

    const customer = await db.customer.findUnique({ where: { id: customerId } });
    if (!customer) {
      return NextResponse.json({ ok: false, error: 'Customer not found' }, { status: 404 });
    }

    const log = await db.customerContactLog.create({
      data: {
        customerId,
        customOrderId: customOrderId || null,
        phoneDialed: phoneDialed || customer.phone || '—',
        callOutcome,
        promisedVisitDate: promisedVisitDate ? new Date(promisedVisitDate) : null,
        notes: notes || null,
        callerUserId: user.id,
      },
    });

    await writeAuditLog({
      userId: user.id,
      action: 'RECORD_CUSTOMER_CALL',
      entityId: log.id,
      entity: 'CustomerContactLog',
      after: {
        customerName: customer.name,
        phoneDialed: log.phoneDialed,
        callOutcome,
        promisedVisitDate: promisedVisitDate || null,
      },
    });

    return NextResponse.json({
      ok: true,
      log,
      message: 'Call outcome recorded successfully in Customer Contact Log',
    });
  } catch (error: any) {
    console.error('Record call log error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to record call log' },
      { status: 500 }
    );
  }
}

export const POST = guard('CUSTOMER_READ_WRITE', handlePOST);
