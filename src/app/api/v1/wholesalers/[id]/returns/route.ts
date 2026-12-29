// Implements: FR-PUR-01..09 | Screen: S-24 | Doc: docs/plans/2026-12-29-part1b-wholesaler-scenarios-and-wiring.md §5.3
import { NextRequest } from 'next/server';
import { guard } from '@/server/guard';
import { returnGoods } from '@/server/services/wholesaler';
import { gramsToMgStrict, rupees, wholesalerAction } from '@/server/wholesalerApi';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest, { params }: { params: { id: string } }) {
  return wholesalerAction(req, 'WHOLESALER_RETURN', params.id, (tx, body, user) =>
    returnGoods(tx, { vendorId: params.id, userId: user.id, date: body.date, note: body.note, billLineId: String(body.billLineId), ratePaise: rupees(body.rate) }));
}

export const POST = guard('PURCHASE_WRITE', handlePOST, { once: true });
