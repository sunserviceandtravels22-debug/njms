import { NextResponse } from 'next/server';
import { db } from '@/server/db';
import { getSessionUser } from '@/server/auth';
import { ItemStatus, Metal } from '@prisma/client';
import { todayInIndia } from '@/server/services/dayClose';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const todayDate = new Date(todayInIndia());

    // Look for today's session
    let session = await db.metalCloseSession.findUnique({
      where: {
        businessDate: todayDate,
      },
      include: {
        lines: true,
      },
    });

    if (!session) {
      // Calculate current book balances
      const items = await db.inventoryItem.findMany({
        where: {
          status: ItemStatus.IN_STOCK,
        },
        select: {
          metal: true,
          purityPpt: true,
          netWeightMg: true,
        },
      });

      let goldFineMg = 0;
      let silverFineMg = 0;

      for (const it of items) {
        const fine = Math.round(((it.netWeightMg || 0) * (it.purityPpt || 916)) / 1000);
        if (it.metal === Metal.GOLD) goldFineMg += fine;
        else silverFineMg += fine;
      }

      session = await db.metalCloseSession.upsert({
        where: { businessDate: todayDate },
        update: {},
        create: {
          shopId: 'main',
          businessDate: todayDate,
          status: 'OPEN',
          openedByUserId: user.id,
          lines: {
            create: [
              {
                metal: Metal.GOLD,
                purityPpt: 916,
                bookFineWeightMg: goldFineMg,
                varianceApproved: false,
              },
              {
                metal: Metal.SILVER,
                purityPpt: 999,
                bookFineWeightMg: silverFineMg,
                varianceApproved: false,
              },
            ],
          },
        },
        include: {
          lines: true,
        },
      });
    }

    return NextResponse.json({
      ok: true,
      data: {
        id: session.id,
        businessDate: session.businessDate.toISOString().slice(0, 10),
        status: session.status,
        lines: session.lines.map((l) => ({
          metal: l.metal,
          purityPpt: l.purityPpt,
          bookFineWeightMg: l.bookFineWeightMg,
          physicalFineWeightMg: l.physicalFineWeightMg,
          varianceMg: l.varianceMg,
          varianceApproved: l.varianceApproved,
        })),
      },
    });
  } catch (error: any) {
    console.error('Metal Close Today Error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to get metal close session' },
      { status: 500 }
    );
  }
}
