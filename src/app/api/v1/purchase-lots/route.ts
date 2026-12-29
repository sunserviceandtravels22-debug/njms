import { todayInIndia } from '@/domain/dates';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { rupeesToPaise, paiseToRupees } from '@/domain/money';
import { computeLotRateFix } from '@/domain/purchase/lotCalculator';
import { guard } from '@/server/guard';
import { postSupplierPurchase, runInTransaction } from '@/server/services/accounting';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const statusFilter = searchParams.get('status') || 'ALL';

    const lots = await db.purchaseLot.findMany({
      include: {
        rateFixEvents: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    const formattedLots = lots.map((l) => {
      const provisionalRateRupees = paiseToRupees(l.provisionalRatePaise);
      const provisionalValueRupees = paiseToRupees(l.provisionalValuePaise);

      return {
        id: l.id,
        vendorId: l.vendorId,
        vendorInvoiceNo: l.vendorInvoiceNo || 'N/A',
        basis: l.basis,
        totalFineMg: l.totalFineMg,
        openFineMg: l.openFineMg,
        provisionalRateRupees,
        provisionalValueRupees,
        status: l.status,
        dueDate: l.dueDate ? l.dueDate.toISOString().split('T')[0] : null,
        rateFixEventsCount: l.rateFixEvents.length,
        createdAt: l.createdAt.toISOString().split('T')[0],
      };
    });

    return NextResponse.json({ ok: true, data: formattedLots });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message || 'Fetch purchase lots error' }, { status: 500 });
  }
}

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { action } = body;

    if (action === 'RATE_FIX') {
      const { lotId, fineMgFixed, fixedRateRupees, note } = body;
      if (!lotId || !fineMgFixed || !fixedRateRupees) {
        return NextResponse.json({ ok: false, error: 'Missing lotId, fineMgFixed, or fixedRateRupees' }, { status: 400 });
      }

      const lot = await db.purchaseLot.findUnique({ where: { id: lotId } });
      if (!lot) {
        return NextResponse.json({ ok: false, error: 'Purchase lot not found' }, { status: 404 });
      }

      const fixedRatePaise = rupeesToPaise(fixedRateRupees);
      const calculation = computeLotRateFix({
        lotFineMg: lot.totalFineMg,
        fixedFineMg: fineMgFixed,
        fixedRatePaisePerGram: fixedRatePaise,
        provisionalRatePaisePerGram: lot.provisionalRatePaise,
        items: [],
      });

      const fixEvent = await db.rateFixEvent.create({
        data: {
          purchaseLotId: lotId,
          fineMgFixed,
          fixedRatePaise,
          metalValuePaise: calculation.totalFixedMetalValuePaise,
          gstPaise: calculation.gstDeltaPaise,
          note: note || 'Rate fix applied',
          byUserId: user.id,
        },
      });

      await runInTransaction((tx) =>
        postSupplierPurchase(tx, {
          refType: 'RATE_FIX',
          refId: fixEvent.id,
          date: new Date(todayInIndia()),
          userId: user.id,
          paise: calculation.metalValueDeltaPaise,
          narration: 'Rate fixed: difference from the provisional value',
        }),
      );

      const newOpenFine = Math.max(0, lot.openFineMg - fineMgFixed);
      const newStatus = newOpenFine === 0 ? 'FIXED' : 'PARTLY_FIXED';

      await db.purchaseLot.update({
        where: { id: lotId },
        data: {
          openFineMg: newOpenFine,
          status: newStatus,
        },
      });

      return NextResponse.json({
        ok: true,
        data: {
          fixEventId: fixEvent.id,
          newStatus,
          metalValueDeltaRupees: paiseToRupees(calculation.metalValueDeltaPaise),
        },
      });
    }

    // Ingest new Purchase Lot
    const { vendorId, vendorInvoiceNo, basis, totalFineMg, provisionalRateRupees, dueDate } = body;
    const provRatePaise = rupeesToPaise(provisionalRateRupees || 7000);
    const provValPaise = BigInt(Math.round((totalFineMg * Number(provRatePaise)) / 1000));

    if (!vendorId || !(Number(totalFineMg) > 0)) {
      return NextResponse.json({ ok: false, error: 'Supplier and fine weight are required' }, { status: 400 });
    }

    const newLot = await runInTransaction(async (tx) => {
      const lot = await tx.purchaseLot.create({
      data: {
        vendorId: vendorId || 'VEND-001',
        vendorInvoiceNo: vendorInvoiceNo || 'INV-' + Math.floor(1000 + Math.random() * 9000),
        basis: basis || 'RATE_OPEN',
        totalFineMg: totalFineMg || 100000, // 100 grams fine
        openFineMg: totalFineMg || 100000,
        provisionalRatePaise: provRatePaise,
        provisionalValuePaise: provValPaise,
        status: 'RATE_OPEN',
        dueDate: dueDate ? new Date(dueDate) : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        createdById: user.id,
      },
    });
      await postSupplierPurchase(tx, {
        refType: 'PURCHASE_LOT',
        refId: lot.id,
        date: new Date(todayInIndia()),
        userId: user.id,
        paise: lot.provisionalValuePaise,
        narration: `Metal bought on account ${lot.vendorInvoiceNo ?? ''}`.trim(),
      });
      return lot;
    });

    return NextResponse.json({ ok: true, data: newLot });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message || 'Purchase lot operation error' }, { status: 500 });
  }
}

export const POST = guard('PURCHASE_WRITE', handlePOST, { once: true });
