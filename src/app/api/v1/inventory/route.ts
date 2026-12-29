import { todayInIndia } from '@/domain/dates';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { writeAuditLog } from '@/server/audit';
import { db } from '@/server/db';
import { Metal, MakingType, ItemStatus } from '@prisma/client';
import { gramsToMg, mgToGrams } from '@/domain/weight';
import { rupeesToPaise, paiseToRupees } from '@/domain/money';
import { syncStock } from '@/server/services/stockLedger';
import { guard } from '@/server/guard';
import { shopRulesFrom, isLotCategory } from '@/domain/settings/shopRules';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const search = searchParams.get('search')?.trim() || '';
    const metal = searchParams.get('metal') as Metal | null;
    const status = searchParams.get('status') as ItemStatus | null;
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '20', 10)));
    const skip = (page - 1) * limit;

    const whereClause: any = {};
    if (metal) whereClause.metal = metal;
    if (status) whereClause.status = status;

    if (search) {
      whereClause.OR = [
        { tagNo: { contains: search } },
        { name: { contains: search } },
        { sku: { contains: search } },
        { huid: { contains: search } },
      ];
    }

    const [items, total] = await Promise.all([
      db.inventoryItem.findMany({
        where: whereClause,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      db.inventoryItem.count({ where: whereClause }),
    ]);

    const formatted = items.map((item) => ({
      id: item.id,
      tagNo: item.tagNo,
      sku: item.sku,
      name: item.name,
      metal: item.metal,
      purityPpt: item.purityPpt,
      category: item.category,
      quantity: item.quantity,
      avgPieceWeightGrams:
        item.quantity > 0 ? Math.round((mgToGrams(item.netWeightMg) / item.quantity) * 1000) / 1000 : 0,
      grossWeightGrams: mgToGrams(item.grossWeightMg), // Displayed in Grams (g)
      stoneWeightGrams: mgToGrams(item.stoneWeightMg),
      netWeightGrams: mgToGrams(item.netWeightMg),
      wholesaleTouchPpt: item.wholesaleTouchPpt || null,
      makingType: item.makingType,
      makingValueRupees: paiseToRupees(item.makingValuePaise), // Displayed in Rupees (₹)
      huid: item.huid || null,
      status: item.status,
      ownership: item.ownership,
      memoInLineId: item.memoInLineId,
      preferredVendorId: item.preferredVendorId,
      costPaise: item.costPaise ? item.costPaise.toString() : null,
      costRupees: item.costPaise ? paiseToRupees(item.costPaise) : null,
      attributesJson: item.attributesJson,
      photoUrl: item.photoUrl || null,
      createdAt: item.createdAt.toISOString(),
    }));

    // Build real-time Category-based Pieces + Weight Rollup (e.g. Jhumka: 8 pcs · 80.000 g)
    const inStockAll = await db.inventoryItem.findMany({
      where: { status: 'IN_STOCK' },
      select: { category: true, metal: true, quantity: true, grossWeightMg: true, netWeightMg: true },
    });
    const catMap = new Map<
      string,
      { category: string; metal: string; totalPieces: number; totalGrossMg: number; totalNetMg: number; lotsCount: number }
    >();
    for (const row of inStockAll) {
      const key = `${row.category}__${row.metal}`;
      const cur = catMap.get(key) || {
        category: row.category,
        metal: row.metal,
        totalPieces: 0,
        totalGrossMg: 0,
        totalNetMg: 0,
        lotsCount: 0,
      };
      cur.totalPieces += row.quantity || 0;
      cur.totalGrossMg += row.grossWeightMg || 0;
      cur.totalNetMg += row.netWeightMg || 0;
      cur.lotsCount += 1;
      catMap.set(key, cur);
    }

    const categorySummary = Array.from(catMap.values())
      .map((c) => ({
        category: c.category,
        metal: c.metal,
        totalPieces: c.totalPieces,
        totalGrossGrams: mgToGrams(c.totalGrossMg),
        totalNetGrams: mgToGrams(c.totalNetMg),
        avgPieceGrams:
          c.totalPieces > 0
            ? Math.round((mgToGrams(c.totalNetMg) / c.totalPieces) * 1000) / 1000
            : 0,
        lotsCount: c.lotsCount,
      }))
      .sort((a, b) => b.totalNetGrams - a.totalNetGrams);

    return NextResponse.json({
      ok: true,
      data: formatted,
      categorySummary,
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
    });
  } catch (error: any) {
    console.error('Fetch inventory error:', error);
    return NextResponse.json({ ok: false, error: 'Failed to fetch inventory' }, { status: 500 });
  }
}

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const {
      name,
      sku,
      category = 'Ring',
      metal = 'GOLD',
      purityPpt = 916,
      quantity = 1,
      wholesaleTouchPpt,
      grossWeightGrams,
      stoneWeightGrams = 0,
      makingType = 'PER_GRAM',
      makingValueRupees = 0,
      huid,
      photoUrl,
      costRupees,
      ownership = 'OWNED',
      vendorName,
      purchaseTerms = 'PAID_IMMEDIATE',
      provisionalRatePerGram,
    } = body;

    if (!name || !name.trim()) {
      return NextResponse.json({ ok: false, error: 'Item name is required' }, { status: 400 });
    }

    const grossG = parseFloat(grossWeightGrams);
    if (!grossG || grossG <= 0) {
      return NextResponse.json({ ok: false, error: 'Gross weight in Grams (g) is required' }, { status: 400 });
    }

    const grossMg = gramsToMg(grossG);
    const stoneMg = gramsToMg(parseFloat(stoneWeightGrams) || 0);
    const netMg = Math.max(0, grossMg - stoneMg);

    const tagNo = `TAG-${Date.now().toString().slice(-8)}`;
    const generatedSku = sku?.trim() || `${category.toUpperCase().slice(0, 3)}-${Date.now().toString().slice(-4)}`;

    const cRupees = parseFloat(costRupees) || 0;
    const costPaise = cRupees > 0 ? rupeesToPaise(cRupees) : null;

    const attributesJson: any = {};
    if (purchaseTerms) attributesJson.purchaseTerms = purchaseTerms;
    if (vendorName) attributesJson.vendorName = vendorName.trim();
    if (provisionalRatePerGram) attributesJson.provisionalRatePerGram = parseFloat(provisionalRatePerGram);
    if (purchaseTerms === 'ON_CREDIT_FLOATING_RATE') {
      attributesJson.settlementStatus = 'UNSETTLED';
      attributesJson.receivedDate = todayInIndia();
    }

    const ruleRow = await db.setting.findUnique({ where: { key: 'shop.rules' } });
    const rules = shopRulesFrom({ 'shop.rules': ruleRow?.value });

    const newItem = await db.inventoryItem.create({
      data: {
        tagNo,
        sku: generatedSku,
        name: name.trim(),
        metal: metal as Metal,
        purityPpt: parseInt(purityPpt, 10) || 916,
        category: category.trim(),
        quantity: Math.max(1, parseInt(quantity, 10) || 1),
        // Lot categories (Settings) are sold by weight; several pieces are counted; a single piece is its own
        trackingMode: isLotCategory(rules, category) ? 'BULK_WEIGHT' : Number(quantity) > 1 ? 'COUNT' : 'UNIQUE',
        wholesaleTouchPpt: wholesaleTouchPpt ? parseInt(wholesaleTouchPpt, 10) : null,
        grossWeightMg: grossMg,
        stoneWeightMg: stoneMg,
        netWeightMg: netMg,
        makingType: (makingType as MakingType) || MakingType.PER_GRAM,
        makingValuePaise: rupeesToPaise(parseFloat(makingValueRupees) || 0),
        costPaise,
        ownership: ownership === 'MEMO_IN' ? 'MEMO_IN' : 'OWNED',
        attributesJson: Object.keys(attributesJson).length > 0 ? attributesJson : undefined,
        huid: huid?.trim() || null,
        photoUrl: photoUrl || null,
        createdById: user.id,
      },
    });

    await syncStock(db, [newItem.id], { type: 'ADDED', userId: user.id, refType: 'INVENTORY', refId: newItem.id });


    await writeAuditLog({
      userId: user.id,
      action: 'CREATE_INVENTORY_ITEM',
      entity: 'InventoryItem',
      entityId: newItem.id,
      after: {
        tagNo: newItem.tagNo,
        name: newItem.name,
        grossWeightGrams: grossG,
      },
    });

    return NextResponse.json({
      ok: true,
      data: {
        ...newItem,
        makingValuePaise: newItem.makingValuePaise.toString(),
        grossWeightGrams: grossG,
        netWeightGrams: mgToGrams(netMg),
        makingValueRupees: parseFloat(makingValueRupees) || 0,
      },
    });
  } catch (error: any) {
    console.error('Create inventory error:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Failed to create inventory item' }, { status: 500 });
  }
}

export const POST = guard('STOCK_WRITE', handlePOST, { once: true });
