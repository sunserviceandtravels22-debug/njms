import { billedItems, editRefusal } from '@/server/services/itemLock';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { writeAuditLog } from '@/server/audit';
import { gramsToMg, mgToGrams } from '@/domain/weight';
import { rupeesToPaise, paiseToRupees } from '@/domain/money';
import { Metal, MakingType, ItemStatus } from '@prisma/client';
import { syncStock } from '@/server/services/stockLedger';
import { guard } from '@/server/guard';
import { canSeeCost } from '@/server/permissions';
import { restateCost, undoIntake } from '@/server/services/stockIntake';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const item = await db.inventoryItem.findUnique({
      where: { id: params.id },
    });

    if (!item) {
      return NextResponse.json({ ok: false, error: 'Inventory item not found' }, { status: 404 });
    }

    return NextResponse.json({
      ok: true,
      data: {
        id: item.id,
        tagNo: item.tagNo,
        sku: item.sku,
        name: item.name,
        metal: item.metal,
        purityPpt: item.purityPpt,
        category: item.category,
        grossWeightGrams: mgToGrams(item.grossWeightMg),
        stoneWeightGrams: mgToGrams(item.stoneWeightMg),
        netWeightGrams: mgToGrams(item.netWeightMg),
        makingType: item.makingType,
        makingValueRupees: paiseToRupees(item.makingValuePaise),
        costRupees: canSeeCost(user.role) && item.costPaise ? paiseToRupees(item.costPaise) : null,
        quantity: item.quantity,
        huid: item.huid || null,
        status: item.status,
        photoUrl: item.photoUrl || null,
        attributesJson: item.attributesJson || null,
        createdAt: item.createdAt.toISOString(),
      },
    });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message || 'Failed to fetch item' }, { status: 500 });
  }
}

async function handlePUT(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const existing = await db.inventoryItem.findUnique({
      where: { id: params.id },
    });

    if (!existing) {
      return NextResponse.json({ ok: false, error: 'Inventory item not found' }, { status: 404 });
    }

    const body = await req.json();
    const {
      name,
      sku,
      category,
      metal,
      purityPpt,
      grossWeightGrams,
      stoneWeightGrams,
      netWeightGrams,
      makingType,
      makingValueRupees,
      costRupees,
      huid,
      status,
      photoUrl,
    } = body;

    const gMg = grossWeightGrams !== undefined ? gramsToMg(parseFloat(grossWeightGrams) || 0) : existing.grossWeightMg;
    const sMg = stoneWeightGrams !== undefined ? gramsToMg(parseFloat(stoneWeightGrams) || 0) : existing.stoneWeightMg;
    const nMg = netWeightGrams !== undefined ? gramsToMg(parseFloat(netWeightGrams) || 0) : Math.max(0, gMg - sMg);

    const refusal = await editRefusal(
      params.id,
      existing,
      {
        metal: metal !== undefined ? String(metal) : existing.metal,
        purityPpt: purityPpt !== undefined ? parseInt(purityPpt, 10) : existing.purityPpt,
        grossWeightMg: gMg,
        stoneWeightMg: sMg,
        netWeightMg: nMg,
        costPaise: costRupees !== undefined && !(Number(costRupees) === 0 && existing.costPaise === null) ? rupeesToPaise(parseFloat(costRupees) || 0) : existing.costPaise,
        status: status !== undefined ? String(status) : existing.status,
      },
      body.reason,
    );
    if (refusal) return NextResponse.json({ ok: false, error: refusal }, { status: 409 });

    const updated = await db.inventoryItem.update({
      where: { id: params.id },
      data: {
        name: name !== undefined ? name.trim() : existing.name,
        sku: sku !== undefined ? sku.trim() : existing.sku,
        category: category !== undefined ? category.trim() : existing.category,
        metal: metal !== undefined ? (metal as Metal) : existing.metal,
        purityPpt: purityPpt !== undefined ? parseInt(purityPpt, 10) : existing.purityPpt,
        grossWeightMg: gMg,
        stoneWeightMg: sMg,
        netWeightMg: nMg,
        makingType: makingType !== undefined ? (makingType as MakingType) : existing.makingType,
        makingValuePaise: makingValueRupees !== undefined ? rupeesToPaise(parseFloat(makingValueRupees) || 0) : existing.makingValuePaise,
        costPaise: costRupees !== undefined && !(Number(costRupees) === 0 && existing.costPaise === null) ? rupeesToPaise(parseFloat(costRupees) || 0) : existing.costPaise,
        huid: huid !== undefined ? (huid ? huid.trim() : null) : existing.huid,
        status: status !== undefined ? (status as ItemStatus) : existing.status,
        photoUrl: photoUrl !== undefined ? photoUrl : existing.photoUrl,
      },
    });

    await syncStock(db, [params.id], { type: 'ADJUSTMENT', userId: user.id, refType: 'INVENTORY', refId: params.id, reason: body.reason || 'Item edited' });
    if (updated.costPaise !== existing.costPaise) await db.$transaction((tx) => restateCost(tx, updated, user.id));


    await writeAuditLog({
      userId: user.id,
      action: 'UPDATE_INVENTORY_ITEM',
      entity: 'InventoryItem',
      entityId: existing.id,
      before: {
        name: existing.name,
        tagNo: existing.tagNo,
        status: existing.status,
        netWeightGrams: mgToGrams(existing.netWeightMg),
      },
      after: {
        name: updated.name,
        tagNo: updated.tagNo,
        status: updated.status,
        netWeightGrams: mgToGrams(updated.netWeightMg),
      },
    });

    return NextResponse.json({
      ok: true,
      message: 'Inventory item updated successfully',
      data: {
        id: updated.id,
        tagNo: updated.tagNo,
        name: updated.name,
        category: updated.category,
        status: updated.status,
      },
    });
  } catch (error: any) {
    console.error('Update inventory item error:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Failed to update item' }, { status: 500 });
  }
}

async function handleDELETE(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const existing = await db.inventoryItem.findUnique({
      where: { id: params.id },
    });

    if (!existing) {
      return NextResponse.json({ ok: false, error: 'Inventory item not found' }, { status: 404 });
    }

    if ((await billedItems([params.id])).length) {
      return NextResponse.json({ ok: false, error: 'This item is on a bill and cannot be deleted. Use a return instead.' }, { status: 409 });
    }
    await db.$transaction(async (tx) => {
      await undoIntake(tx, existing, user.id);
      await tx.inventoryItem.delete({ where: { id: params.id } });
    });
    await syncStock(db, [params.id], { type: 'REMOVED', userId: user.id, refType: 'INVENTORY', refId: params.id, reason: 'Item deleted' });

    await writeAuditLog({
      userId: user.id,
      action: 'DELETE_INVENTORY_ITEM',
      entity: 'InventoryItem',
      entityId: existing.id,
      before: {
        tagNo: existing.tagNo,
        name: existing.name,
        status: existing.status,
      },
    });

    return NextResponse.json({ ok: true, message: 'Item deleted successfully' });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message || 'Failed to delete item' }, { status: 500 });
  }
}

export const PUT = guard('STOCK_WRITE', handlePUT);
export const DELETE = guard('STOCK_DELETE', handleDELETE);
