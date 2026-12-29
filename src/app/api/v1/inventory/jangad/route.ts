import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { writeAuditLog } from '@/server/audit';
import { db } from '@/server/db';
import { rupeesToPaise, paiseToRupees } from '@/domain/money';
import { mgToGrams } from '@/domain/weight';

import { receiveDeposit } from '@/server/services/jangadMoney';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const search = searchParams.get('search')?.trim() || '';
    const statusParam = searchParams.get('status') || 'ALL';
    const customerId = searchParams.get('customerId') || undefined;
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '20', 10)));
    const skip = (page - 1) * limit;

    const now = new Date();
    const whereClause: any = {};

    if (customerId) {
      whereClause.customerId = customerId;
    }

    if (statusParam === 'OVERDUE') {
      whereClause.status = { in: ['OPEN', 'PARTIALLY_SETTLED'] };
      whereClause.returnDeadline = { lt: now };
    } else if (statusParam !== 'ALL') {
      whereClause.status = statusParam;
    }

    if (search) {
      whereClause.OR = [
        { voucherNo: { contains: search } },
        { customer: { name: { contains: search } } },
        { customer: { phone: { contains: search } } },
      ];
    }

    const [vouchers, total, openCount, overdueCount] = await Promise.all([
      db.jangadVoucher.findMany({
        where: whereClause,
        include: {
          customer: {
            select: { id: true, name: true, phone: true, city: true },
          },
          items: {
            include: {
              inventoryItem: {
                select: { id: true, tagNo: true, name: true, metal: true, purityPpt: true, category: true },
              },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      db.jangadVoucher.count({ where: whereClause }),
      db.jangadVoucher.count({ where: { status: { in: ['OPEN', 'PARTIALLY_SETTLED'] } } }),
      db.jangadVoucher.count({
        where: {
          status: { in: ['OPEN', 'PARTIALLY_SETTLED'] },
          returnDeadline: { lt: now },
        },
      }),
    ]);

    const formatted = vouchers.map((v) => {
      const isPastDeadline = v.status !== 'CLOSED' && new Date(v.returnDeadline) < now;
      const msDiff = new Date(v.returnDeadline).getTime() - now.getTime();
      const hoursRemaining = Math.round(msDiff / (1000 * 60 * 60));
      const hoursElapsed = Math.round((now.getTime() - new Date(v.issuedDate).getTime()) / (1000 * 60 * 60));

      const totalItems = v.items.length;
      const withCustomerCount = v.items.filter((i) => i.status === 'WITH_CUSTOMER').length;
      const returnedCount = v.items.filter((i) => i.status === 'RETURNED_TO_STOCK').length;
      const soldCount = v.items.filter((i) => i.status === 'BOUGHT_IN_SALE').length;

      let totalValuePaise = 0n;
      let totalGrossWeightMg = 0;
      for (const item of v.items) {
        totalValuePaise += item.provisionalValuePaise;
        totalGrossWeightMg += item.grossWeightMg;
      }

      return {
        id: v.id,
        voucherNo: v.voucherNo,
        customerId: v.customerId,
        customer: v.customer,
        issuedDate: v.issuedDate.toISOString().split('T')[0],
        returnDeadline: v.returnDeadline.toISOString().split('T')[0],
        securityDepositPaise: v.securityDepositPaise.toString(),
        securityDepositRupees: paiseToRupees(v.securityDepositPaise),
        status: isPastDeadline ? 'OVERDUE' : v.status,
        dbStatus: v.status,
        notes: v.notes,
        hoursElapsed,
        hoursRemaining,
        isOverdue: isPastDeadline,
        totalItems,
        withCustomerCount,
        returnedCount,
        soldCount,
        totalGrossWeightGrams: mgToGrams(totalGrossWeightMg),
        totalValuePaise: totalValuePaise.toString(),
        totalValueRupees: paiseToRupees(totalValuePaise),
        createdAt: v.createdAt.toISOString(),
        items: v.items.map((item) => ({
          id: item.id,
          voucherId: item.voucherId,
          inventoryItemId: item.inventoryItemId,
          tagNo: item.inventoryItem.tagNo,
          name: item.inventoryItem.name,
          metal: item.inventoryItem.metal,
          purityPpt: item.inventoryItem.purityPpt,
          category: item.inventoryItem.category,
          grossWeightGrams: mgToGrams(item.grossWeightMg),
          netWeightGrams: mgToGrams(item.netWeightMg),
          provisionalValueRupees: paiseToRupees(item.provisionalValuePaise),
          status: item.status,
          returnedAt: item.returnedAt ? item.returnedAt.toISOString() : null,
          returnedScaleWeightGrams: item.returnedScaleWeightMg ? mgToGrams(item.returnedScaleWeightMg) : null,
          weightCheckPassed: item.weightCheckPassed,
          convertedSaleId: item.convertedSaleId,
        })),
      };
    });

    return NextResponse.json({
      ok: true,
      data: formatted,
      stats: {
        total,
        openCount,
        overdueCount,
      },
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
    });
  } catch (error: any) {
    console.error('Fetch jangad vouchers error:', error);
    return NextResponse.json({ ok: false, error: 'Failed to fetch Jangad vouchers' }, { status: 500 });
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
      customerId,
      issuedDate,
      returnDeadline,
      securityDepositRupees = 0,
      securityDepositPaise,
      notes,
      depositPaymentMode,
      items = [],
    } = body;

    if (!customerId) {
      return NextResponse.json({ ok: false, error: 'Customer is mandatory for Jangad delivery challan' }, { status: 400 });
    }

    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ ok: false, error: 'At least one ornament must be selected for Jangad approval' }, { status: 400 });
    }

    // Verify customer exists
    const customer = await db.customer.findUnique({ where: { id: customerId } });
    if (!customer) {
      return NextResponse.json({ ok: false, error: 'Customer not found' }, { status: 404 });
    }

    // Verify all items exist and are IN_STOCK
    const itemIds = items.map((i: any) => i.inventoryItemId);
    const existingItems = await db.inventoryItem.findMany({
      where: { id: { in: itemIds } },
    });

    if (existingItems.length !== itemIds.length) {
      return NextResponse.json({ ok: false, error: 'One or more inventory items were not found' }, { status: 404 });
    }

    for (const item of existingItems) {
      if (item.status !== 'IN_STOCK') {
        return NextResponse.json(
          { ok: false, error: `Item ${item.tagNo} (${item.name}) is not IN_STOCK (current status: ${item.status})` },
          { status: 400 }
        );
      }
    }

    // Security deposit in paise
    let depositPaise = 0n;
    if (securityDepositPaise !== undefined) {
      depositPaise = BigInt(securityDepositPaise);
    } else if (securityDepositRupees) {
      depositPaise = rupeesToPaise(Number(securityDepositRupees));
    }

    // Dates
    const now = new Date();
    const issueDateObj = issuedDate ? new Date(issuedDate) : now;
    let deadlineObj: Date;
    if (returnDeadline) {
      deadlineObj = new Date(returnDeadline);
    } else {
      deadlineObj = new Date(issueDateObj);
      deadlineObj.setDate(deadlineObj.getDate() + 2); // 48-hour standard trial
    }

    // Generate unique sequential voucher number: JNG-YYYY-XXXX
    const currentYear = issueDateObj.getFullYear();
    const countThisYear = await db.jangadVoucher.count({
      where: {
        createdAt: {
          gte: new Date(currentYear, 0, 1),
          lt: new Date(currentYear + 1, 0, 1),
        },
      },
    });
    const voucherNo = `JNG-${currentYear}-${(countThisYear + 1).toString().padStart(4, '0')}`;

    // Atomic transaction: create voucher, items, update inventory status to ON_APPROVAL
    const voucher = await db.$transaction(async (tx) => {
      const createdVoucher = await tx.jangadVoucher.create({
        data: {
          voucherNo,
          customerId,
          issuedDate: issueDateObj,
          returnDeadline: deadlineObj,
          securityDepositPaise: depositPaise,
          status: 'OPEN',
          notes: notes || null,
          createdById: user.id,
        },
      });

      for (const reqItem of items) {
        const invItem = existingItems.find((e) => e.id === reqItem.inventoryItemId)!;
        
        let provisionalValPaise = 0n;
        if (reqItem.provisionalValuePaise) {
          provisionalValPaise = BigInt(reqItem.provisionalValuePaise);
        } else if (reqItem.provisionalValueRupees) {
          provisionalValPaise = rupeesToPaise(Number(reqItem.provisionalValueRupees));
        } else {
          // Default to costPaise or estimated value
          provisionalValPaise = invItem.costPaise ?? 0n;
        }

        await tx.jangadItem.create({
          data: {
            voucherId: createdVoucher.id,
            inventoryItemId: invItem.id,
            grossWeightMg: invItem.grossWeightMg,
            netWeightMg: invItem.netWeightMg,
            provisionalValuePaise: provisionalValPaise,
            status: 'WITH_CUSTOMER',
          },
        });

        // Lock inventory item status
        await tx.inventoryItem.update({
          where: { id: invItem.id },
          data: { status: 'ON_APPROVAL' },
        });
      }

      await receiveDeposit(tx, createdVoucher, user.id, depositPaymentMode);

      return createdVoucher;
    });

    // Write audit log
    await writeAuditLog({
      userId: user.id,
      action: 'CREATE_JANGAD_VOUCHER',
      entityId: voucher.id,
      entity: 'JangadVoucher',
      after: {
        voucherNo: voucher.voucherNo,
        customerName: customer.name,
        customerPhone: customer.phone,
        itemsCount: items.length,
        returnDeadline: deadlineObj.toISOString(),
        depositRupees: paiseToRupees(depositPaise),
      },
    });

    return NextResponse.json({
      ok: true,
      voucherId: voucher.id,
      voucherNo: voucher.voucherNo,
      message: `Jangad Approval Challan ${voucher.voucherNo} created successfully`,
    });
  } catch (error: any) {
    console.error('Create jangad error:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Failed to create Jangad voucher' }, { status: 500 });
  }
}

export const POST = guard('SALE_READ_WRITE', handlePOST, { once: true });
