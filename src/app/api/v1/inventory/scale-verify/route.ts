import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser, verifyPin } from '@/server/auth';
import { writeAuditLog } from '@/server/audit';
import { db } from '@/server/db';
import { verifyScaleWeight, SARAFA_SCALE_TOLERANCE_MG } from '@/domain/inventory/scaleVerify';
import { gramsToMg } from '@/domain/weight';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const {
      inventoryItemId,
      tagNo,
      measuredWeightMg,
      measuredWeightGrams,
      managerPinOverride,
      customToleranceMg = SARAFA_SCALE_TOLERANCE_MG,
    } = body;

    if (!inventoryItemId && !tagNo) {
      return NextResponse.json(
        { ok: false, error: 'Either inventoryItemId or tagNo is required' },
        { status: 400 }
      );
    }

    const item = await db.inventoryItem.findFirst({
      where: inventoryItemId ? { id: inventoryItemId } : { tagNo: String(tagNo).trim() },
    });

    if (!item) {
      return NextResponse.json(
        { ok: false, error: 'Inventory item not found' },
        { status: 404 }
      );
    }

    // Determine measured weight in mg
    let measuredMg = 0;
    if (typeof measuredWeightMg === 'number') {
      measuredMg = Math.round(measuredWeightMg);
    } else if (typeof measuredWeightGrams === 'number') {
      measuredMg = gramsToMg(measuredWeightGrams);
    } else {
      return NextResponse.json(
        { ok: false, error: 'Valid measuredWeightMg or measuredWeightGrams is required' },
        { status: 400 }
      );
    }

    const scaleResult = verifyScaleWeight({
      expectedGrossWeightMg: item.grossWeightMg,
      measuredWeightMg: measuredMg,
      customToleranceMg,
    });

    // Check if within tolerance
    if (scaleResult.isWithinTolerance) {
      return NextResponse.json({
        ok: true,
        scaleResult,
        overridden: false,
        item: {
          id: item.id,
          tagNo: item.tagNo,
          name: item.name,
          metal: item.metal,
          expectedGrossWeightMg: item.grossWeightMg,
        },
      });
    }

    // Variance exceeded tolerance
    if (managerPinOverride) {
      // Verify manager PIN
      const managers = await db.user.findMany({
        where: {
          role: { in: ['OWNER', 'MANAGER'] },
          active: true,
        },
      });

      let pinValid = false;
      let authorizedByUserId = user.id;

      for (const mgr of managers) {
        if (await verifyPin(mgr.id, managerPinOverride)) {
          pinValid = true;
          authorizedByUserId = mgr.id;
          break;
        }
      }

      if (!pinValid) {
        return NextResponse.json(
          {
            ok: false,
            requiresManagerPin: true,
            error: 'Invalid Manager PIN. Weight variance override rejected.',
            scaleResult,
          },
          { status: 403 }
        );
      }

      // Audit log security variance
      await writeAuditLog({
        userId: user.id,
        action: 'SECURITY_WEIGHT_VARIANCE',
        entityId: item.id,
        entity: 'InventoryItem',
        after: {
          tagNo: item.tagNo,
          itemName: item.name,
          expectedGrossWeightMg: item.grossWeightMg,
          measuredWeightMg: measuredMg,
          varianceMg: scaleResult.varianceMg,
          severity: scaleResult.severity,
          authorizedByUserId,
        },
      });

      return NextResponse.json({
        ok: true,
        overridden: true,
        authorizedByUserId,
        scaleResult,
        item: {
          id: item.id,
          tagNo: item.tagNo,
          name: item.name,
          metal: item.metal,
          expectedGrossWeightMg: item.grossWeightMg,
        },
      });
    }

    // Weight variance exceeded and no PIN provided
    return NextResponse.json(
      {
        ok: false,
        requiresManagerPin: true,
        error: scaleResult.messageEn,
        scaleResult,
        item: {
          id: item.id,
          tagNo: item.tagNo,
          name: item.name,
          metal: item.metal,
          expectedGrossWeightMg: item.grossWeightMg,
        },
      },
      { status: 422 }
    );
  } catch (error: any) {
    console.error('Scale verify error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Scale verification failed' },
      { status: 500 }
    );
  }
}

export const POST = guard('SALE_READ_WRITE', handlePOST);
