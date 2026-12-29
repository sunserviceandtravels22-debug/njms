import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { safeJsonResponse } from '@/lib/json';
import { POST as batchPost } from './batch/route';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const startDate = searchParams.get('startDate');
    const endDate = searchParams.get('endDate');
    const customerId = searchParams.get('customerId');
    const disposition = searchParams.get('disposition');
    const search = searchParams.get('search')?.trim();
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '50', 10)));
    const skip = (page - 1) * limit;

    const where: any = {};

    if (startDate || endDate) {
      where.voucherDate = {};
      if (startDate) {
        where.voucherDate.gte = new Date(startDate);
      }
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        where.voucherDate.lte = end;
      }
    }

    if (customerId) {
      where.customerId = customerId;
    }

    if (disposition && disposition !== 'ALL') {
      where.disposition = disposition;
    }

    if (search) {
      where.OR = [
        { voucherNo: { contains: search } },
        { customerName: { contains: search } },
        { customerPhone: { contains: search } },
      ];
    }

    const [vouchers, totalCount, aggregations] = await Promise.all([
      db.oldGoldVoucher.findMany({
        where,
        include: {
          items: true,
          customer: {
            select: { id: true, name: true, phone: true },
          },
        },
        orderBy: [{ voucherDate: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: limit,
      }),
      db.oldGoldVoucher.count({ where }),
      db.oldGoldVoucher.aggregate({
        where,
        _sum: {
          totalGoldGrossMg: true,
          totalSilverGrossMg: true,
          totalSuggestedPaise: true,
          totalAgreedPaise: true,
          variancePaise: true,
        },
      }),
    ]);

    return safeJsonResponse({
      ok: true,
      data: vouchers,
      pagination: {
        page,
        limit,
        total: totalCount,
        totalPages: Math.ceil(totalCount / limit),
      },
      summary: {
        totalGoldGrossMg: aggregations._sum.totalGoldGrossMg || 0,
        totalSilverGrossMg: aggregations._sum.totalSilverGrossMg || 0,
        totalSuggestedPaise: aggregations._sum.totalSuggestedPaise || 0n,
        totalAgreedPaise: aggregations._sum.totalAgreedPaise || 0n,
        variancePaise: aggregations._sum.variancePaise || 0n,
      },
    });
  } catch (error: any) {
    console.error('Failed to get old gold vouchers:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to list old gold vouchers' },
      { status: 500 }
    );
  }
}

async function handlePOST(req: NextRequest) {
  // If request contains body with "items" array, delegate to batchPost
  // If request contains legacy single-item format (grossWeightGrams), adapt it to items array
  try {
    const rawBody = await req.json();
    if (rawBody.items && Array.isArray(rawBody.items)) {
      const clonedReq = new NextRequest(req.url, {
        method: 'POST',
        headers: req.headers,
        body: JSON.stringify(rawBody),
      });
      return batchPost(clonedReq, {});
    }

    // Convert legacy format to batch format
    const grossGrams = parseFloat(rawBody.grossWeightGrams || '0');
    const stoneGrams = parseFloat(rawBody.stoneDeductionGrams || '0');
    const otherGrams = parseFloat(rawBody.otherDeductionGrams || '0');
    const purityPpt = parseInt(rawBody.testedPurityPpt || '916', 10);
    const deductionBp = parseInt(rawBody.deductionBp || '150', 10);
    const rateRupeesPerGram = parseFloat(rawBody.fineRateRupeesPerGram || '0'); // no made-up rate
    const ratePaisePerGram = BigInt(Math.round(rateRupeesPerGram * 100));

    const adaptedPayload = {
      voucherDate: rawBody.voucherDate || new Date().toISOString(),
      customerId: rawBody.customerId,
      customerName: rawBody.sellerName,
      customerPhone: rawBody.sellerPhone,
      disposition: 'CASH_PAYOUT',
      paymentMode: rawBody.paymentMode || 'CASH',
      notes: rawBody.notes,
      items: [
        {
          metal: 'GOLD',
          category: 'Old Gold Scrap',
          grossWeightMg: Math.round(grossGrams * 1000),
          stoneWeightMg: Math.round(stoneGrams * 1000),
          otherDeductionMg: Math.round(otherGrams * 1000),
          purityLabel: `${purityPpt} Touch`,
          testedPurityPpt: purityPpt,
          meltLossBp: deductionBp,
          benchmarkRatePaisePerGram: ratePaisePerGram,
        },
      ],
    };

    const adaptedReq = new NextRequest(req.url, {
      method: 'POST',
      headers: req.headers,
      body: JSON.stringify(adaptedPayload),
    });

    return batchPost(adaptedReq, {});
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
}

export const POST = guard('SALE_READ_WRITE', handlePOST); // the batch route below refuses repeats
