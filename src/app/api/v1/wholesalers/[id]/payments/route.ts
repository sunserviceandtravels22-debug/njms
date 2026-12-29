// Implements: FR-PUR-01..09 | Screen: S-24 | Doc: docs/plans/2026-12-29-part1b-wholesaler-scenarios-and-wiring.md §5.3
import { NextRequest } from 'next/server';
import { guard } from '@/server/guard';
import { payMetal, payMoney, valueFor } from '@/server/services/wholesaler';
import { gramsToMgStrict, rupees, wholesalerAction } from '@/server/wholesalerApi';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest, { params }: { params: { id: string } }) {
  return wholesalerAction(req, 'WHOLESALER_PAYMENT', params.id, async (tx, body, user) => {
    const who = { vendorId: params.id, userId: user.id, date: body.date, note: body.note };
    // One voucher can hold several lines, for example part cash and part gold
    for (const line of Array.isArray(body.lines) ? body.lines : []) {
      if (line.kind === 'MONEY') {
        await payMoney(tx, { ...who, paise: rupees(line.amount), mode: line.mode, fundAccountId: line.fundAccountId });
        continue;
      }
      const metal = line.metal === 'SILVER' ? 'SILVER' : 'GOLD';
      const source = line.source === 'OLD_METAL' ? 'OLD_METAL' : 'BULLION';
      const fineMg = gramsToMgStrict(line.fineGrams);
      await payMetal(tx, {
        ...who,
        metal,
        source,
        fineMg,
        costPaise: line.cost === undefined || line.cost === '' ? await valueFor(tx, metal, source, fineMg) : rupees(line.cost),
        against: line.against === 'RUPEES' ? 'RUPEES' : 'GRAMS',
        agreedRatePaise: rupees(line.rate),
        order: line.soldFirst ? 'SOLD_FIRST' : 'OLDEST',
      });
    }
    return null;
  });
}

export const POST = guard('VENDOR_SETTLE', handlePOST, { once: true });
