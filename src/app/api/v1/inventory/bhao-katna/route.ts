import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { writeAuditLog } from '@/server/audit';
import { db } from '@/server/db';
import { executeBhaoKatna, RateBasis } from '@/domain/inventory/bhaoKatna';
import { rupeesToPaise, paiseToRupees } from '@/domain/money';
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
      itemIds,
      agreedRateRupeesPerGram,
      agreedRatePaisePerGram,
      rateBasis = 'PER_GRAM_FINE',
      targetBenchmarkTouchPpt,
      vendorId,
      notes,
    } = body;

    if (!Array.isArray(itemIds) || itemIds.length === 0) {
      return NextResponse.json(
        { ok: false, error: 'At least one inventory item must be selected for Bhao Katna fixing' },
        { status: 400 }
      );
    }

    let ratePaise = 0n;
    if (agreedRatePaisePerGram !== undefined) {
      ratePaise = BigInt(agreedRatePaisePerGram);
    } else if (agreedRateRupeesPerGram !== undefined) {
      ratePaise = rupeesToPaise(Number(agreedRateRupeesPerGram));
    } else {
      return NextResponse.json(
        { ok: false, error: 'Agreed metal rate per gram (Rupees or Paise) is required' },
        { status: 400 }
      );
    }

    if (ratePaise <= 0n) {
      return NextResponse.json(
        { ok: false, error: 'Metal rate must be greater than zero' },
        { status: 400 }
      );
    }

    // Fetch items from DB
    const items = await db.inventoryItem.findMany({
      where: { id: { in: itemIds } },
    });

    if (items.length !== itemIds.length) {
      return NextResponse.json(
        { ok: false, error: 'One or more items could not be found' },
        { status: 404 }
      );
    }

    // Prepare domain calculation input
    const bhaoInput = {
      items: items.map((i) => ({
        itemId: i.id,
        grossWeightMg: i.grossWeightMg,
        netWeightMg: i.netWeightMg,
        purityPpt: i.purityPpt,
        currentCostPaise: i.costPaise ?? 0n,
      })),
      agreedRatePaisePerGram: ratePaise,
      rateBasis: rateBasis as RateBasis,
      targetBenchmarkTouchPpt: targetBenchmarkTouchPpt ? Number(targetBenchmarkTouchPpt) : undefined,
    };

    const calculationResult = executeBhaoKatna(bhaoInput);

    // Apply cost revision in database transaction
    await db.$transaction(async (tx) => {
      for (const res of calculationResult.itemResults) {
        await tx.inventoryItem.update({
          where: { id: res.itemId },
          data: {
            costPaise: res.revisedCostPaise,
          },
        });
      }
    });

    // Write audit log
    await writeAuditLog({
      userId: user.id,
      action: 'BHAO_KATNA_RATE_FIXING',
      entityId: items[0].id,
      entity: 'InventoryItem',
      after: {
        totalItems: calculationResult.totalItems,
        rateBasis,
        agreedRateRupeesPerGram: paiseToRupees(ratePaise),
        totalFineWeightGrams: calculationResult.totalFineWeightMg / 1000,
        totalPreviousCostRupees: paiseToRupees(calculationResult.totalPreviousCostPaise),
        totalRevisedCostRupees: paiseToRupees(calculationResult.totalRevisedCostPaise),
        totalCostVarianceRupees: paiseToRupees(calculationResult.totalCostVariancePaise),
        vendorId: vendorId || null,
        notes: notes || null,
      },
    });

    return NextResponse.json({
      ok: true,
      message: `Bhao Katna successfully executed for ${items.length} items at ₹${paiseToRupees(ratePaise)}/g`,
      summary: {
        totalItems: calculationResult.totalItems,
        rateBasis,
        agreedRateRupeesPerGram: paiseToRupees(ratePaise),
        totalGrossWeightGrams: calculationResult.totalGrossWeightMg / 1000,
        totalNetWeightGrams: calculationResult.totalNetWeightMg / 1000,
        totalFineWeightGrams: calculationResult.totalFineWeightMg / 1000,
        totalPreviousCostRupees: paiseToRupees(calculationResult.totalPreviousCostPaise),
        totalRevisedCostRupees: paiseToRupees(calculationResult.totalRevisedCostPaise),
        totalCostVarianceRupees: paiseToRupees(calculationResult.totalCostVariancePaise),
        items: calculationResult.itemResults.map((r) => {
          const original = items.find((it) => it.id === r.itemId)!;
          return {
            itemId: r.itemId,
            tagNo: original.tagNo,
            name: original.name,
            metal: original.metal,
            purityPpt: original.purityPpt,
            grossWeightGrams: r.grossWeightMg / 1000,
            netWeightGrams: r.netWeightMg / 1000,
            fineWeightGrams: r.fineWeightMg / 1000,
            targetBenchmarkWeightGrams: r.targetBenchmarkWeightMg ? r.targetBenchmarkWeightMg / 1000 : null,
            previousCostRupees: paiseToRupees(r.previousCostPaise),
            revisedCostRupees: paiseToRupees(r.revisedCostPaise),
            varianceRupees: paiseToRupees(r.variancePaise),
          };
        }),
      },
    });
  } catch (error: any) {
    console.error('Bhao katna error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to execute Bhao Katna' },
      { status: 500 }
    );
  }
}

export const POST = guard('STOCK_WRITE', handlePOST);
