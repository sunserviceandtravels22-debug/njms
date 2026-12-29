import { todayInIndia } from '@/domain/dates';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { HallmarkService } from '@/server/services/hallmarkService';
import { safeJsonResponse } from '@/lib/json';
import { guard } from '@/server/guard';
import { writeAuditLog } from '@/server/audit';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const status = searchParams.get('status') || undefined;

    const batches = await HallmarkService.listBatches(status);
    return safeJsonResponse({ ok: true, data: batches });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message || 'Failed to fetch hallmark batches' }, { status: 500 });
  }
}

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { dispatchDate, centreId, itemIds } = body;

    if (!Array.isArray(itemIds) || itemIds.length === 0) {
      return NextResponse.json({ ok: false, error: 'At least one inventory item is required' }, { status: 400 });
    }

    if (!centreId) {
      return NextResponse.json({ ok: false, error: 'Assay Centre ID is required' }, { status: 400 });
    }

    const batch = await HallmarkService.createBatch({
      dispatchDate: dispatchDate ? new Date(dispatchDate) : new Date(todayInIndia()),
      centreId,
      itemIds,
      userId: user.id,
    });

    await writeAuditLog({ userId: user.id, action: 'HALLMARK_SENT', entity: 'HallmarkBatch', entityId: String((batch as { id: string }).id), after: { items: (batch as { items?: unknown[] }).items?.length } });
    return safeJsonResponse({ ok: true, data: batch });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message || 'Failed to create hallmark batch' }, { status: 500 });
  }
}

export const POST = guard('STOCK_WRITE', handlePOST, { once: true });
