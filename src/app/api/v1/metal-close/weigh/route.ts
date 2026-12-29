import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/server/db';
import { getSessionUser } from '@/server/auth';
import { Metal } from '@prisma/client';
import { guard } from '@/server/guard';
import { todayInIndia } from '@/server/services/dayClose';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { lines } = body;

    if (!Array.isArray(lines) || lines.length === 0) {
      return NextResponse.json(
        { ok: false, error: 'Weighment lines array is required' },
        { status: 400 }
      );
    }

    const todayDate = new Date(todayInIndia());

    const session = await db.metalCloseSession.findUnique({
      where: { businessDate: todayDate },
      include: { lines: true },
    });

    if (!session) {
      return NextResponse.json(
        { ok: false, error: 'No active metal close session found for today' },
        { status: 404 }
      );
    }

    // Update each line with physical weighment and compute variance
    for (const item of lines) {
      const metalEnum = item.metal === 'SILVER' ? Metal.SILVER : Metal.GOLD;
      const targetLine = session.lines.find(
        (l) => l.metal === metalEnum && l.purityPpt === item.purityPpt
      );

      const physicalFineWeightMg = Number(item.physicalFineWeightMg) || 0;

      if (targetLine) {
        const varianceMg = physicalFineWeightMg - targetLine.bookFineWeightMg;
        const varianceApproved = Math.abs(varianceMg) <= 50; // Auto-pass variance within 50mg scale tolerance

        await db.metalCloseLine.update({
          where: { id: targetLine.id },
          data: {
            physicalFineWeightMg,
            varianceMg,
            varianceApproved,
          },
        });
      } else {
        // Create new line if not pre-seeded
        await db.metalCloseLine.create({
          data: {
            sessionId: session.id,
            metal: metalEnum,
            purityPpt: item.purityPpt,
            bookFineWeightMg: physicalFineWeightMg,
            physicalFineWeightMg,
            varianceMg: 0,
            varianceApproved: true,
          },
        });
      }
    }

    // Refresh session status
    const updatedLines = await db.metalCloseLine.findMany({
      where: { sessionId: session.id },
    });

    const allBalanced = updatedLines.every((l) => l.varianceApproved || l.varianceMg === 0);

    const updatedSession = await db.metalCloseSession.update({
      where: { id: session.id },
      data: {
        status: allBalanced ? 'BALANCED' : 'OPEN',
        closedByUserId: allBalanced ? user.id : undefined,
      },
      include: { lines: true },
    });

    return NextResponse.json({
      ok: true,
      message: 'Physical weighment recorded successfully',
      session: updatedSession,
    });
  } catch (error: any) {
    console.error('Record Metal Weighment Error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to record weighment' },
      { status: 500 }
    );
  }
}

export const POST = guard('STOCK_WRITE', handlePOST);
