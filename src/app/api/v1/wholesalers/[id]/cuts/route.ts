// Implements: FR-PUR-01..09 | Screen: S-24 | Doc: docs/plans/2026-12-29-part1b-wholesaler-scenarios-and-wiring.md §5.3
import { NextRequest } from 'next/server';
import { guard } from '@/server/guard';
import { cutRate } from '@/server/services/wholesaler';
import { gramsToMgStrict, rupees, wholesalerAction } from '@/server/wholesalerApi';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest, { params }: { params: { id: string } }) {
  return wholesalerAction(req, 'WHOLESALER_RATE_CUT', params.id, (tx, body, user) =>
    cutRate(tx, {
      vendorId: params.id,
      userId: user.id,
      date: body.date,
      note: body.note,
      metal: body.metal === 'SILVER' ? 'SILVER' : 'GOLD',
      fineMg: gramsToMgStrict(body.fineGrams),
      ratePaise: rupees(body.rate),
      billId: body.billId || undefined,
      order: body.soldFirst ? 'SOLD_FIRST' : 'OLDEST',
    }), { pin: true });
}

export const POST = guard('VENDOR_SETTLE', handlePOST, { once: true });
