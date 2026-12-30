import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { writeAuditLog } from '@/server/audit';
import { db } from '@/server/db';
import { Direction } from '@prisma/client';
import { gramsToMg } from '@/domain/weight';
import { rupeesToPaise } from '@/domain/money';
import { guard } from '@/server/guard';
import { CashError, recordEntry } from '@/server/services/cashEntries';

export const dynamic = 'force-dynamic';

async function handlePUT(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const order = await db.customOrder.findUnique({
      where: { id: params.id },
      include: {
        jobCards: {
          where: { status: 'ISSUED' },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });

    if (!order) {
      return NextResponse.json({ ok: false, error: 'Custom order not found' }, { status: 404 });
    }

    const jobCard = order.jobCards[0];
    if (!jobCard) {
      return NextResponse.json(
        { ok: false, error: 'No active Karigar Job Card found for this order to reconcile' },
        { status: 400 }
      );
    }

    const body = await req.json();
    const {
      finishedGrossWeightGrams,
      finishedNetWeightGrams,
      scrapReturnedGrams = 0,
      laborPaidRupees = 0,
      paymentMode = 'CASH',
      confirmed = false,
    } = body;

    const finishedGrossG = parseFloat(finishedGrossWeightGrams || '0');
    const finishedNetG = parseFloat(finishedNetWeightGrams || '0');
    const scrapG = parseFloat(scrapReturnedGrams || '0');

    if (isNaN(finishedGrossG) || finishedGrossG <= 0) {
      return NextResponse.json(
        { ok: false, error: 'Finished ornament gross weight must be greater than zero' },
        { status: 400 }
      );
    }

    const finishedGrossMg = gramsToMg(finishedGrossG);
    const finishedNetMg = gramsToMg(finishedNetG > 0 ? finishedNetG : finishedGrossG);
    const scrapReturnedMg = gramsToMg(scrapG);

    // Sarafa Metal Loss Calculation:
    // actualLoss = metalIssued - finishedNet - scrapReturned
    const actualLossMg = jobCard.metalIssuedMg - finishedNetMg - scrapReturnedMg;
    const allowableLossMg = Math.round(
      (jobCard.metalIssuedMg * Number(order.customAgreedWastagePercent)) / 100
    );
    const lossVariancePassed = actualLossMg <= allowableLossMg;

    const laborPaidPaise = rupeesToPaise(parseFloat(laborPaidRupees || '0'));
    const now = new Date();

    await db.$transaction(async (tx) => {
      // 1. Update Job Card
      await tx.karigarJobCard.update({
        where: { id: jobCard.id },
        data: {
          finishedGrossMg,
          finishedNetMg,
          scrapReturnedMg,
          actualLossMg,
          lossVariancePassed,
          totalLaborPaidPaise: laborPaidPaise,
          status: 'RECONCILED',
          reconciledAt: now,
        },
      });

      // 2. Record return in Metal Issue Ledger
      await tx.metalIssueLedger.create({
        data: {
          jobCardId: jobCard.id,
          direction: Direction.IN,
          metal: order.metal,
          purityPpt: order.targetPurityPpt,
          weightMg: finishedNetMg + scrapReturnedMg,
          fineWeightMg: Math.round(((finishedNetMg + scrapReturnedMg) * order.targetPurityPpt) / 1000),
          scaleVerified: true,
          byUserId: user.id,
        },
      });

      if (laborPaidPaise > 0n) {
        await recordEntry(tx, {
          userId: user.id,
          role: user.role as 'OWNER',
          direction: 'OUT',
          mode: String(paymentMode).toUpperCase(),
          amountPaise: laborPaidPaise,
          purpose: 'KARIGAR',
          party: jobCard.karigarVendorId,
          note: `Labour for order ${order.orderNo}, job card ${jobCard.cardNo}`,
          confirmed: confirmed === true,
        });
      }

      // 3. Update Order status to READY_IN_SHOP
      await tx.customOrder.update({
        where: { id: order.id },
        data: { status: 'READY_IN_SHOP' },
      });
    });

    // Write audit log
    await writeAuditLog({
      userId: user.id,
      action: 'RECONCILE_KARIGAR_HISAB',
      entityId: jobCard.id,
      entity: 'KarigarJobCard',
      after: {
        cardNo: jobCard.cardNo,
        orderNo: order.orderNo,
        metalIssuedGrams: jobCard.metalIssuedMg / 1000,
        finishedNetGrams: finishedNetG,
        scrapGrams: scrapG,
        actualLossGrams: actualLossMg / 1000,
        lossVariancePassed,
      },
    });

    return NextResponse.json({
      ok: true,
      message: `Karigar Hisab reconciled successfully for ${order.orderNo}. Loss: ${(actualLossMg / 1000).toFixed(3)}g (Status: READY_IN_SHOP)`,
      hisab: {
        metalIssuedGrams: jobCard.metalIssuedMg / 1000,
        finishedGrossGrams: finishedGrossG,
        finishedNetGrams: finishedNetG,
        scrapReturnedGrams: scrapG,
        actualLossGrams: actualLossMg / 1000,
        allowableLossGrams: allowableLossMg / 1000,
        lossVariancePassed,
      },
    });
  } catch (error: any) {
    if (error instanceof CashError) {
      return NextResponse.json({ ok: false, error: error.message, code: error.confirm ? 'CONFIRM' : undefined }, { status: error.status });
    }
    console.error('Reconcile karigar error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to reconcile Karigar Hisab' },
      { status: 500 }
    );
  }
}

export const PUT = guard('STOCK_WRITE', handlePUT, { once: true });
