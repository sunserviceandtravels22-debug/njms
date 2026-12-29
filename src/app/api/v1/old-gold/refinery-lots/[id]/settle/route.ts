import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { safeJsonResponse } from '@/lib/json';
import { guard } from '@/server/guard';
import { writeAuditLog } from '@/server/audit';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { actualFineMg, refiningChargePaise = 0, settlementMode = 'BULLION_RETURN' } = body;

    const lot = await (db as any).refineryLot.findUnique({ where: { id: params.id } });
    if (!lot) return NextResponse.json({ ok: false, error: 'Refinery lot not found' }, { status: 404 });
    if (lot.status === 'SETTLED') return NextResponse.json({ ok: false, error: 'Lot already settled' }, { status: 400 });

    const recoveryVarianceMg = Number(actualFineMg) - lot.expectedFineMg;

    const settlement = await db.$transaction(async (tx) => {
      const txClient = tx as any;

      const s = await txClient.refinerySettlement.create({
        data: {
          lotId: lot.id,
          actualFineMg: Number(actualFineMg),
          refiningChargePaise: BigInt(refiningChargePaise),
          recoveryVarianceMg,
          settlementMode,
          settledById: user.id,
        },
      });

      await txClient.refineryLot.update({
        where: { id: lot.id },
        data: {
          status: 'SETTLED',
          settledAt: new Date(),
        },
      });

      return s;
    });

    await writeAuditLog({ userId: user.id, action: 'REFINERY_LOT_SETTLED', entity: 'RefineryLot', entityId: params.id, after: { settled: true } });
    return safeJsonResponse({ ok: true, data: settlement });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
}

export const POST = guard('PURCHASE_WRITE', handlePOST, { once: true });
