// Implements: FR-PUR-01..09 | Screen: S-24 | Doc: docs/plans/2026-12-29-part1b-wholesaler-scenarios-and-wiring.md §5.3
import { NextRequest } from 'next/server';
import { guard } from '@/server/guard';
import { receiveGoods, type GoodsLine } from '@/server/services/wholesaler';
import { gramsToMgStrict, rupees, wholesalerAction } from '@/server/wholesalerApi';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest, { params }: { params: { id: string } }) {
  return wholesalerAction(req, 'WHOLESALER_BILL', params.id, (tx, body, user) =>
    receiveGoods(tx, {
      vendorId: params.id,
      userId: user.id,
      date: body.date,
      note: body.note,
      vendorBillNo: body.vendorBillNo,
      rateFixed: Boolean(body.rateFixed),
      ratePaise: { GOLD: rupees(body.goldRate), SILVER: rupees(body.silverRate) },
      gstPaise: rupees(body.gst),
      lines: (Array.isArray(body.lines) ? body.lines : []).map(
        (l: any): GoodsLine => ({
          name: String(l.name ?? ''),
          category: String(l.category ?? ''),
          metal: l.metal === 'SILVER' ? 'SILVER' : 'GOLD',
          purityPpt: Math.round(Number(l.purityPpt) || 0),
          pieces: Math.max(1, Math.round(Number(l.pieces) || 1)),
          grossMg: gramsToMgStrict(l.grossGrams),
          stoneMg: gramsToMgStrict(l.stoneGrams),
          touchPpt: Math.round((Number(l.touchPct) || 0) * 10),
          makingPaise: rupees(l.makingCharged),
          huid: l.huid,
          saleMakingPaise: rupees(l.saleMakingPerGram),
        }),
      ),
    }));
}

export const POST = guard('PURCHASE_WRITE', handlePOST, { once: true });
