import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { writeAuditLog } from '@/server/audit';
import { db } from '@/server/db';
import { Direction, Metal } from '@prisma/client';
import { gramsToMg } from '@/domain/weight';
import { rupeesToPaise } from '@/domain/money';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const order = await db.customOrder.findUnique({
      where: { id: params.id },
      include: { customer: true },
    });

    if (!order) {
      return NextResponse.json({ ok: false, error: 'Custom order not found' }, { status: 404 });
    }

    const body = await req.json();
    const {
      karigarVendorId,
      metalIssuedGrams,
      metalIssuedPurityPpt = 916,
      targetCompletionDate,
      makingLaborRateRupees = 250,
    } = body;

    if (!karigarVendorId) {
      return NextResponse.json({ ok: false, error: 'Karigar / Goldsmith vendor is required' }, { status: 400 });
    }

    const issuedG = parseFloat(metalIssuedGrams || '0');
    if (isNaN(issuedG) || issuedG <= 0) {
      return NextResponse.json({ ok: false, error: 'Metal issued weight must be greater than zero' }, { status: 400 });
    }

    const metalIssuedMg = gramsToMg(issuedG);
    const metalIssuedFineMg = Math.round(metalIssuedMg * (parseInt(metalIssuedPurityPpt, 10) / 1000));

    const targetDate = targetCompletionDate ? new Date(targetCompletionDate) : order.karigarTargetDate;
    const now = new Date();
    const currentYear = now.getFullYear();

    const countThisYear = await db.karigarJobCard.count({
      where: {
        createdAt: {
          gte: new Date(currentYear, 0, 1),
          lt: new Date(currentYear + 1, 0, 1),
        },
      },
    });
    const cardNo = `JOB-${currentYear}-${(countThisYear + 1).toString().padStart(4, '0')}`;

    const jobCard = await db.$transaction(async (tx) => {
      const createdCard = await tx.karigarJobCard.create({
        data: {
          cardNo,
          customOrderId: order.id,
          karigarVendorId,
          issuedDate: now,
          targetCompletionDate: targetDate,
          metalIssuedMg,
          metalIssuedFineMg,
          makingLaborRatePaise: rupeesToPaise(parseFloat(makingLaborRateRupees || '0')),
          status: 'ISSUED',
          byUserId: user.id,
        },
      });

      // Record Metal Issue Ledger entry
      await tx.metalIssueLedger.create({
        data: {
          jobCardId: createdCard.id,
          direction: Direction.OUT,
          metal: order.metal,
          purityPpt: parseInt(metalIssuedPurityPpt, 10),
          weightMg: metalIssuedMg,
          fineWeightMg: metalIssuedFineMg,
          scaleVerified: true,
          byUserId: user.id,
        },
      });

      // Update Custom Order status
      await tx.customOrder.update({
        where: { id: order.id },
        data: { status: 'METAL_ISSUED' },
      });

      return createdCard;
    });

    // Write audit log
    await writeAuditLog({
      userId: user.id,
      action: 'ISSUE_KARIGAR_JOB_CARD',
      entityId: jobCard.id,
      entity: 'KarigarJobCard',
      after: {
        cardNo: jobCard.cardNo,
        orderNo: order.orderNo,
        metalIssuedGrams: issuedG,
        karigarVendorId,
      },
    });

    return NextResponse.json({
      ok: true,
      jobCard,
      message: `Karigar Job Card ${jobCard.cardNo} issued successfully!`,
    });
  } catch (error: any) {
    console.error('Issue job card error:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Failed to issue job card' }, { status: 500 });
  }
}

export const POST = guard('SALE_READ_WRITE', handlePOST);
