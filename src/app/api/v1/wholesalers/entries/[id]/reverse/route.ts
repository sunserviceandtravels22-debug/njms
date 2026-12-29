// Implements: FR-PUR-01..09 | Screen: S-24 | Doc: docs/plans/2026-12-29-part1b-wholesaler-scenarios-and-wiring.md §5.3
import { NextRequest } from 'next/server';
import { guard } from '@/server/guard';
import { reverseEntry } from '@/server/services/wholesaler';
import { wholesalerAction } from '@/server/wholesalerApi';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest, { params }: { params: { id: string } }) {
  return wholesalerAction(
    req,
    'WHOLESALER_REVERSAL',
    params.id,
    (tx, body, user) => reverseEntry(tx, { entryId: params.id, userId: user.id, reason: String(body.reason ?? '') }),
    { pin: true },
  );
}

export const POST = guard('VENDOR_SETTLE', handlePOST, { once: true });
