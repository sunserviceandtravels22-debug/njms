import { ON_HAND_STATUSES } from '@/domain/inventory/stockState';
import { stockTotals } from '@/domain/inventory/stockView';
import { todayInIndia } from '@/domain/dates';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { writeAuditLog } from '@/server/audit';
import { db } from '@/server/db';
import { Metal, MakingType, ItemStatus } from '@prisma/client';
import { mgToGrams } from '@/domain/weight';
import { paiseToRupees } from '@/domain/money';
import { guard } from '@/server/guard';
import { canSeeCost } from '@/server/permissions';
import { checkPiece, sourceByKey } from '@/domain/inventory/intake';
import { takeIntoStock } from '@/server/services/stockIntake';
import { placeTree } from '@/server/services/places';
import { address } from '@/domain/places/places';
import { costRequired } from '@/server/services/stockRules';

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
    const category = searchParams.get('category')?.trim();
    const purity = Number(searchParams.get('purity')) || 0;
    const olderThan = Number(searchParams.get('olderThan')) || 0;
    const inHand = searchParams.get('inHand') === '1';
    const missing = searchParams.get('missing'); // photo | huid | cost
    const sort = searchParams.get('sort') || 'newest';
    const orderBy =
      sort === 'oldest' ? { createdAt: 'asc' as const }
      : sort === 'weight' ? { netWeightMg: 'desc' as const }
      : sort === 'tag' ? { tagNo: 'asc' as const }
      : { createdAt: 'desc' as const };

    const whereClause: any = {};
    if (metal) whereClause.metal = metal;
    if (status) whereClause.status = status;
    else if (inHand) whereClause.status = { in: ON_HAND_STATUSES };
    if (category) whereClause.category = category;
    if (purity) whereClause.purityPpt = purity;
    if (olderThan) whereClause.createdAt = { lt: new Date(Date.now() - olderThan * 86_400_000) };
    if (missing === 'photo') whereClause.photoUrl = null;
    if (missing === 'huid') whereClause.huid = null;
    if (missing === 'cost') whereClause.costPaise = null;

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
        orderBy,
        skip,
        take: limit,
      }),
      db.inventoryItem.count({ where: whereClause }),
    ]);

    const tree = await placeTree(db);
    const formatted = items.map((item) => ({
      id: item.id,
      // Where to fetch it from
      place: item.placeId && tree.has(item.placeId) ? address(tree, item.placeId) : null,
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
      // Cost is for the manager and owner only
      costPaise: canSeeCost(user.role) && item.costPaise !== null ? item.costPaise.toString() : null,
      costRupees: canSeeCost(user.role) && item.costPaise !== null ? paiseToRupees(item.costPaise) : null,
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

    // Totals and filter choices cover everything that matches, not only this page
    const [matching, categories, purities] = await Promise.all([
      db.inventoryItem.findMany({ where: whereClause, select: { quantity: true, netWeightMg: true, purityPpt: true, metal: true, costPaise: true } }),
      db.inventoryItem.findMany({ distinct: ['category'], select: { category: true }, orderBy: { category: 'asc' } }),
      db.inventoryItem.findMany({ distinct: ['purityPpt'], select: { purityPpt: true }, orderBy: { purityPpt: 'desc' } }),
    ]);
    const sums = stockTotals(matching);

    return NextResponse.json({
      ok: true,
      data: formatted,
      categorySummary,
      totals: {
        entries: sums.entries,
        pieces: sums.pieces,
        netGrams: mgToGrams(sums.netMg),
        goldFineGrams: mgToGrams(sums.goldFineMg),
        silverFineGrams: mgToGrams(sums.silverFineMg),
        costRupees: !canSeeCost(user.role) ? null : paiseToRupees(sums.costPaise),
      },
      facets: { categories: categories.map((c) => c.category), purities: purities.map((p) => p.purityPpt) },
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

    const checked = checkPiece({
      name,
      category,
      metal,
      purityPpt,
      grossGrams: grossG,
      stoneGrams: stoneWeightGrams,
      quantity,
      huid,
      costRupees,
      makingType,
      makingRupees: makingValueRupees,
    });
    if ('error' in checked) return NextResponse.json({ ok: false, error: checked.error }, { status: 400 });
    const piece = checked.piece;
    const netMg = piece.netMg;
    if (piece.costPaise === null && (await costRequired())) {
      return NextResponse.json({ ok: false, error: 'Enter the cost (required in Settings)' }, { status: 400 });
    }
    if (piece.huid && (await db.inventoryItem.findFirst({ where: { huid: piece.huid, status: 'IN_STOCK' } }))) {
      return NextResponse.json({ ok: false, error: `HUID ${piece.huid} is already in stock` }, { status: 400 });
    }

    const attributesJson: any = {};
    if (purchaseTerms) attributesJson.purchaseTerms = purchaseTerms;
    if (vendorName) attributesJson.vendorName = vendorName.trim();
    if (provisionalRatePerGram) attributesJson.provisionalRatePerGram = parseFloat(provisionalRatePerGram);
    if (purchaseTerms === 'ON_CREDIT_FLOATING_RATE') {
      attributesJson.settlementStatus = 'UNSETTLED';
      attributesJson.receivedDate = todayInIndia();
    }
    const source = sourceByKey(String(body.source ?? ''))?.key ?? (purchaseTerms === 'ON_CREDIT_FLOATING_RATE' ? 'CREDIT' : 'OPENING');

    const newItem = await db.$transaction(async (tx) => {
      const [made] = await takeIntoStock(tx, {
        pieces: [
          {
            ...piece,
            sku: sku?.trim() || undefined,
            extra: {
              wholesaleTouchPpt: wholesaleTouchPpt ? parseInt(wholesaleTouchPpt, 10) : null,
              ownership: ownership === 'MEMO_IN' ? 'MEMO_IN' : 'OWNED',
              attributesJson: Object.keys(attributesJson).length > 0 ? attributesJson : undefined,
              photoUrl: photoUrl || null,
            },
          },
        ],
        source,
        mode: body.paymentMode,
        userId: user.id,
        placeId: body.placeId || null,
        refType: 'INVENTORY',
        batchId: `ONE-${Date.now()}`,
      });
      return made;
    });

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
        costPaise: canSeeCost(user.role) && newItem.costPaise !== null ? newItem.costPaise.toString() : null,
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
