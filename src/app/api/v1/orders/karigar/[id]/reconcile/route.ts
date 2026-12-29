import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { safeJsonResponse } from '@/lib/json';
import { writeAuditLog } from '@/server/audit';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const {
      karigarId,
      issuedMetalMg,
      returnedJewelryNetMg,
      returnedScrapMg = 0,
      actualLossMg,
      maxAllowedLossBp = 100, // 1%
      makingChargePaise = 0,
      ratePaisePerGram: givenRate,
    } = body;

    const recorded = givenRate ? null : await db.rateSnapshot.findFirst({ orderBy: { effectiveAt: 'desc' } });
    const ratePaisePerGram = Number(givenRate ?? recorded?.gold24Paise ?? 0);
    if (!(ratePaisePerGram > 0)) {
      return NextResponse.json({ ok: false, error: "No gold rate is set. Enter today's rate first." }, { status: 400 });
    }

    const issued = Number(issuedMetalMg);
    const finished = Number(returnedJewelryNetMg);
    const scrap = Number(returnedScrapMg);
    const loss = Number(actualLossMg);

    const allowedLoss = Math.round((issued * maxAllowedLossBp) / 10000);
    const excessLossMg = loss - allowedLoss;
    const isDisputed = excessLossMg > 0;

    const result = await db.$transaction(async (tx) => {
      const txClient = tx as any;

      let dispute = null;
      if (isDisputed && txClient.karigarDisputeResolution) {
        const variancePaise = (BigInt(excessLossMg) * BigInt(ratePaisePerGram)) / 1000n;
        dispute = await txClient.karigarDisputeResolution.create({
          data: {
            jobCardId: params.id,
            karigarId: karigarId || 'KARIGAR_DEFAULT',
            issueType: 'WEIGHT_SHORTAGE',
            varianceMg: excessLossMg,
            variancePaise,
            resolution: 'DEDUCT_PAYMENT',
            resolvedById: user.id,
          },
        });
      }

      // Update Karigar metal account if exists
      if (txClient.karigarMaster && karigarId) {
        await txClient.karigarMaster.update({
          where: { id: karigarId },
          data: {
            metalAccountMg: { decrement: BigInt(finished + scrap + loss) },
          },
        }).catch(() => null);
      }

      return {
        jobCardId: params.id,
        issuedMetalMg: issued,
        accountedMetalMg: finished + scrap + loss,
        actualLossMg: loss,
        allowedLossMg: allowedLoss,
        excessLossMg: isDisputed ? excessLossMg : 0,
        status: isDisputed ? 'RECONCILED_WITH_DISPUTE' : 'RECONCILED_CLEAN',
        dispute,
      };
    });

    await writeAuditLog({
      userId: user.id,
      action: 'KARIGAR_JOB_RECONCILED',
      entity: 'KarigarJobCard',
      entityId: params.id,
      after: result,
    });

    return safeJsonResponse({ ok: true, data: result });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
}

export const POST = guard('STOCK_WRITE', handlePOST);
