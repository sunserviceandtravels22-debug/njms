import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { z } from 'zod';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

const updateMemoSchema = z.object({
  status: z.enum(['OPEN', 'CLOSED']).optional(),
  notes: z.string().optional(),
  returnByDate: z.string().datetime().optional().transform((v) => v ? new Date(v) : undefined),
});

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const resolvedParams = await Promise.resolve(params);
    const id = resolvedParams?.id;

    if (!id) {
      return NextResponse.json({ ok: false, error: 'Missing memo ID' }, { status: 400 });
    }

    const memo = await db.memoIn.findFirst({
      where: {
        OR: [{ id }, { shopMemoNo: id }],
      },
      include: {
        lines: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!memo) {
      return NextResponse.json({ ok: false, error: 'Memo not found' }, { status: 404 });
    }

    return NextResponse.json({ ok: true, data: memo });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message || 'Failed to fetch memo' }, { status: 500 });
  }
}

async function handlePATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const resolvedParams = await Promise.resolve(params);
    const id = resolvedParams?.id;

    if (!id) {
      return NextResponse.json({ ok: false, error: 'Missing memo ID' }, { status: 400 });
    }

    const body = await req.json();
    const parsed = updateMemoSchema.parse(body);

    const existing = await db.memoIn.findFirst({
      where: {
        OR: [{ id }, { shopMemoNo: id }],
      },
    });

    if (!existing) {
      return NextResponse.json({ ok: false, error: 'Memo not found' }, { status: 404 });
    }

    const updated = await db.memoIn.update({
      where: { id: existing.id },
      data: {
        ...(parsed.status ? { status: parsed.status } : {}),
        ...(parsed.notes !== undefined ? { notes: parsed.notes } : {}),
        ...(parsed.returnByDate ? { returnByDate: parsed.returnByDate } : {}),
      },
      include: {
        lines: true,
      },
    });

    return NextResponse.json({ ok: true, data: updated });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message || 'Failed to update memo' }, { status: 400 });
  }
}

export const PATCH = guard('PURCHASE_WRITE', handlePATCH);
