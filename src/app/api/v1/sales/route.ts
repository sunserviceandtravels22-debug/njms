import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { paiseToRupees } from '@/domain/money';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const search = searchParams.get('search')?.trim() || '';
    const status = searchParams.get('status')?.trim() || '';

    const whereClause: any = {};

    if (status && status !== 'ALL') {
      whereClause.status = status;
    }

    if (search) {
      whereClause.OR = [
        { invoiceNo: { contains: search } },
        { customer: { name: { contains: search } } },
        { customer: { phone: { contains: search } } },
        { items: { some: { tagNo: { contains: search } } } },
        { items: { some: { name: { contains: search } } } },
      ];
    }

    const sales = await db.sale.findMany({
      where: whereClause,
      include: {
        customer: true,
        items: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 150,
    });

    const formatted = sales.map((s) => ({
      id: s.id,
      invoiceNo: s.invoiceNo,
      date: s.date.toISOString(),
      createdAt: s.createdAt.toISOString(),
      status: s.status,
      customer: s.customer ? {
        id: s.customer.id,
        name: s.customer.name,
        phone: s.customer.phone,
        city: s.customer.city,
      } : null,
      totalRupees: paiseToRupees(s.totalPaise),
      paidRupees: paiseToRupees(s.paidPaise),
      oldGoldAdjRupees: paiseToRupees(s.oldGoldAdjPaise),
      items: s.items.map((i) => ({
        id: i.id,
        inventoryItemId: i.inventoryItemId,
        tagNo: i.tagNo,
        name: i.name,
        metal: i.metal,
        purityPpt: i.purityPpt,
        grossWeightGrams: (i.grossWeightMg / 1000).toFixed(3),
        netWeightGrams: (i.netWeightMg / 1000).toFixed(3),
        totalRupees: paiseToRupees(i.totalPaise),
      })),
    }));

    return NextResponse.json({ ok: true, data: formatted });
  } catch (error: any) {
    console.error('Fetch sales error:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Failed to fetch sales' }, { status: 500 });
  }
}

