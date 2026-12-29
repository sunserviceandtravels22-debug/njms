import { todayInIndia } from '@/domain/dates';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { HallmarkService } from '@/server/services/hallmarkService';
import { safeJsonResponse } from '@/lib/json';
import { guard } from '@/server/guard';
import { writeAuditLog } from '@/server/audit';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { receivedDate, items } = body;

    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ ok: false, error: 'At least one item mapping is required' }, { status: 400 });
    }

    const updatedBatch = await HallmarkService.receiveBatch({
      batchId: params.id,
      receivedDate: receivedDate ? new Date(receivedDate) : new Date(todayInIndia()),
      items,
      userId: user.id,
    });

    await writeAuditLog({ userId: user.id, action: 'HALLMARK_RECEIVED', entity: 'HallmarkBatch', entityId: params.id, after: { received: true } });
    return safeJsonResponse({ ok: true, data: updatedBatch });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message || 'Failed to receive hallmark batch' }, { status: 500 });
  }
}

export const POST = guard('STOCK_WRITE', handlePOST);
