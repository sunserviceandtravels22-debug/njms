// Implements: FR-PUR-01..09 | Screen: S-24 | Doc: docs/plans/2026-12-29-part1b-wholesaler-scenarios-and-wiring.md §5.3
import { NextRequest } from 'next/server';
import { guard } from '@/server/guard';
import { adjust } from '@/server/services/wholesaler';
import { gramsToMgStrict, rupees, wholesalerAction } from '@/server/wholesalerApi';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest, { params }: { params: { id: string } }) {
  return wholesalerAction(req, 'WHOLESALER_ADJUSTMENT', params.id, (tx, body, user) =>
    adjust(tx, {
      vendorId: params.id,
      userId: user.id,
      date: body.date,
      note: body.note,
      kind: body.kind,
      metal: body.metal === 'SILVER' ? 'SILVER' : body.metal === 'GOLD' ? 'GOLD' : undefined,
      fineMg: gramsToMgStrict(body.fineGrams),
      ratePaise: rupees(body.rate),
      paise: rupees(body.amount),
    }), { pin: true });
}

export const POST = guard('VENDOR_SETTLE', handlePOST, { once: true });
