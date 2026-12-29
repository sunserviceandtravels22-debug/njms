import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { writeLog } from '@/server/services/activityLog';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const history = await db.activityLog.findMany({
      where: {
        entityType: 'GIRVI_LOAN',
        entityId: params.id,
        action: { startsWith: 'PRINT_' },
      },
      orderBy: { at: 'desc' },
      take: 30,
    });

    return NextResponse.json({
      ok: true,
      printCount: history.length,
      data: history.map((h) => ({
        id: h.id.toString(),
        action: h.action,
        at: h.at.toISOString(),
        after: h.after,
      })),
    });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message || 'Failed to load print history' }, { status: 500 });
  }
}

async function handlePOST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const documentType = (body.documentType || 'PLEDGE_TICKET').toUpperCase();
    const format = (body.format || 'A5').toUpperCase();

    const priorCount = await db.activityLog.count({
      where: {
        entityType: 'GIRVI_LOAN',
        entityId: params.id,
        action: `PRINT_${documentType}`,
      },
    });

    const copyNumber = priorCount + 1;
    const isDuplicate = copyNumber > 1;

    await writeLog({
      module: 'GIRVI',
      entityType: 'GIRVI_LOAN',
      entityId: params.id,
      action: `PRINT_${documentType}`,
      after: {
        documentType,
        format,
        copyNumber,
        copyLabel: isDuplicate ? 'DUPLICATE' : 'ORIGINAL',
      },
      userId: user.id,
      tx: db,
    });

    return NextResponse.json({
      ok: true,
      copyNumber,
      isDuplicate,
      copyLabel: isDuplicate ? 'DUPLICATE' : 'ORIGINAL',
    });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message || 'Failed to log print' }, { status: 500 });
  }
}

export const POST = guard('GIRVI_CREATE', handlePOST);
