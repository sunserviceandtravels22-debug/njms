import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { paiseToRupees } from '@/domain/money';
import { mgToGrams } from '@/domain/weight';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const voucher = await db.jangadVoucher.findUnique({
      where: { id: params.id },
      include: {
        customer: true,
        items: {
          include: {
            inventoryItem: true,
          },
        },
      },
    });

    if (!voucher) {
      return NextResponse.json({ ok: false, error: 'Jangad voucher not found' }, { status: 404 });
    }

    const now = new Date();
    const isPastDeadline = voucher.status !== 'CLOSED' && new Date(voucher.returnDeadline) < now;
    const msDiff = new Date(voucher.returnDeadline).getTime() - now.getTime();
    const hoursRemaining = Math.round(msDiff / (1000 * 60 * 60));
    const hoursElapsed = Math.round((now.getTime() - new Date(voucher.issuedDate).getTime()) / (1000 * 60 * 60));

    let totalValuePaise = 0n;
    let totalGrossWeightMg = 0;
    let totalNetWeightMg = 0;

    for (const item of voucher.items) {
      totalValuePaise += item.provisionalValuePaise;
      totalGrossWeightMg += item.grossWeightMg;
      totalNetWeightMg += item.netWeightMg;
    }

    return NextResponse.json({
      ok: true,
      voucher: {
        id: voucher.id,
        voucherNo: voucher.voucherNo,
        customerId: voucher.customerId,
        customer: voucher.customer,
        issuedDate: voucher.issuedDate.toISOString().split('T')[0],
        returnDeadline: voucher.returnDeadline.toISOString().split('T')[0],
        securityDepositPaise: voucher.securityDepositPaise.toString(),
        securityDepositRupees: paiseToRupees(voucher.securityDepositPaise),
        status: isPastDeadline ? 'OVERDUE' : voucher.status,
        dbStatus: voucher.status,
        notes: voucher.notes,
        hoursElapsed,
        hoursRemaining,
        isOverdue: isPastDeadline,
        totalItems: voucher.items.length,
        totalGrossWeightGrams: mgToGrams(totalGrossWeightMg),
        totalNetWeightGrams: mgToGrams(totalNetWeightMg),
        totalValuePaise: totalValuePaise.toString(),
        totalValueRupees: paiseToRupees(totalValuePaise),
        createdAt: voucher.createdAt.toISOString(),
        items: voucher.items.map((item) => ({
          id: item.id,
          voucherId: item.voucherId,
          inventoryItemId: item.inventoryItemId,
          tagNo: item.inventoryItem.tagNo,
          sku: item.inventoryItem.sku,
          name: item.inventoryItem.name,
          metal: item.inventoryItem.metal,
          purityPpt: item.inventoryItem.purityPpt,
          category: item.inventoryItem.category,
          huid: item.inventoryItem.huid,
          grossWeightGrams: mgToGrams(item.grossWeightMg),
          grossWeightMg: item.grossWeightMg,
          netWeightGrams: mgToGrams(item.netWeightMg),
          netWeightMg: item.netWeightMg,
          provisionalValueRupees: paiseToRupees(item.provisionalValuePaise),
          provisionalValuePaise: item.provisionalValuePaise.toString(),
          status: item.status,
          returnedAt: item.returnedAt ? item.returnedAt.toISOString() : null,
          returnedScaleWeightGrams: item.returnedScaleWeightMg ? mgToGrams(item.returnedScaleWeightMg) : null,
          returnedScaleWeightMg: item.returnedScaleWeightMg,
          weightCheckPassed: item.weightCheckPassed,
          convertedSaleId: item.convertedSaleId,
        })),
      },
    });
  } catch (error: any) {
    console.error('Get jangad error:', error);
    return NextResponse.json({ ok: false, error: 'Failed to fetch voucher' }, { status: 500 });
  }
}
