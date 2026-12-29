import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { writeAuditLog } from '@/server/audit';
import { db } from '@/server/db';
import { Metal, MakingType, ItemStatus } from '@prisma/client';
import { gramsToMg } from '@/domain/weight';
import { rupeesToPaise } from '@/domain/money';
import { syncStock } from '@/server/services/stockLedger';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const items = body.items || [];

    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { ok: false, error: 'No items provided for bulk ingestion' },
        { status: 400 }
      );
    }

    if (items.length > 500) {
      return NextResponse.json(
        { ok: false, error: 'Maximum 500 items can be ingested in a single batch' },
        { status: 400 }
      );
    }

    // Check for duplicate tag numbers in database and payload
    const payloadTags = items.map((i: any) => String(i.tagNo || '').trim()).filter(Boolean);
    const existingItems = await db.inventoryItem.findMany({
      where: { tagNo: { in: payloadTags } },
      select: { tagNo: true },
    });

    if (existingItems.length > 0) {
      const existingList = existingItems.map((e) => e.tagNo).join(', ');
      return NextResponse.json(
        { ok: false, error: `Duplicate tag numbers already exist in vault: ${existingList}` },
        { status: 400 }
      );
    }

    // Ingest items atomically
    const createdItems = await db.$transaction(async (tx) => {
      const created = [];
      for (const it of items) {
        const grossG = parseFloat(it.grossWeightGrams || '0');
        const stoneG = parseFloat(it.stoneWeightGrams || '0');
        const netG = Math.max(0, grossG - stoneG);

        const grossMg = gramsToMg(grossG);
        const stoneMg = gramsToMg(stoneG);
        const netMg = gramsToMg(netG);

        const makingVal = parseFloat(it.makingValueRupees || '0');
        const makingPaise = rupeesToPaise(makingVal);

        const item = await tx.inventoryItem.create({
          data: {
            tagNo: String(it.tagNo).trim(),
            sku: String(it.sku || it.tagNo).trim(),
            name: String(it.name || 'Jewelry Item').trim(),
            metal: it.metal === 'SILVER' ? Metal.SILVER : Metal.GOLD,
            purityPpt: parseInt(it.purityPpt || '916', 10),
            category: String(it.category || 'Ornaments').trim(),
            grossWeightMg: grossMg,
            stoneWeightMg: stoneMg,
            netWeightMg: netMg,
            makingType: it.makingType === 'PERCENT' ? MakingType.PERCENT : it.makingType === 'FLAT' ? MakingType.FLAT : MakingType.PER_GRAM,
            makingValuePaise: makingPaise,
            huid: it.huid ? String(it.huid).trim().toUpperCase() : null,
            status: ItemStatus.IN_STOCK,
            createdById: user.id,
          },
        });
        created.push(item);
      }
      await syncStock(tx, created.map((c: { id: string }) => c.id), { type: 'ADDED', userId: user.id, refType: 'BULK_ENTRY' });
      return created;
    });

    // Write audit log
    await writeAuditLog({
      userId: user.id,
      action: 'BULK_INVENTORY_INGESTION',
      entityId: createdItems[0].id,
      entity: 'InventoryItem',
      after: {
        totalIngested: createdItems.length,
        firstTag: createdItems[0].tagNo,
        lastTag: createdItems[createdItems.length - 1].tagNo,
      },
    });

    return NextResponse.json({
      ok: true,
      message: `Successfully ingested ${createdItems.length} ornaments into vault inventory`,
      count: createdItems.length,
    });
  } catch (error: any) {
    console.error('Bulk ingestion error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to ingest inventory items' },
      { status: 500 }
    );
  }
}

export const POST = guard('STOCK_WRITE', handlePOST, { once: true });
