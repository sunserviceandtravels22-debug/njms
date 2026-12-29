import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { returnAllRemainingMemoLines } from '@/server/services/memoIn';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

async function handlePOST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const resolvedParams = await Promise.resolve(params);
    const id = resolvedParams?.id;
    const body = await req.json().catch(() => ({}));
    const reason = body.reason?.trim() || 'Consignment closed & remaining pieces returned to wholesaler';

    const memo = await db.memoIn.findFirst({
      where: { OR: [{ id }, { shopMemoNo: id }] },
    });
    if (!memo) return NextResponse.json({ ok: false, error: 'Memo not found' }, { status: 404 });

    const result = await returnAllRemainingMemoLines(memo.id, reason, user.id);
    return NextResponse.json({ ok: true, data: result });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message || 'Return all failed' }, { status: 500 });
  }
}

export const POST = guard('PURCHASE_WRITE', handlePOST);
