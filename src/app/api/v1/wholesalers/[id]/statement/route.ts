// Implements: FR-PUR-01..09 | Screen: S-24 | Doc: docs/plans/2026-12-29-part1b-wholesaler-scenarios-and-wiring.md §5.3
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { paiseToRupees } from '@/domain/money';
import { billLines } from '@/server/services/wholesaler';

export const dynamic = 'force-dynamic';

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  if (user.role === 'STAFF') return NextResponse.json({ ok: false, error: 'Not allowed' }, { status: 403 });

  const partner = await db.tradePartner.findUnique({ where: { id: params.id } });
  if (!partner || partner.partnerType !== 'WHOLESALER') {
    return NextResponse.json({ ok: false, error: 'Wholesaler not found' }, { status: 404 });
  }
  const [entries, bills] = await Promise.all([
    db.supplierEntry.findMany({ where: { vendorId: params.id }, orderBy: [{ businessDate: 'asc' }, { createdAt: 'asc' }] }),
    billLines(db, params.id),
  ]);

  const reversed = new Set(entries.map((e) => e.reversedOfId).filter(Boolean));
  let goldMg = 0;
  let silverMg = 0;
  let paise = 0n;
  const rows = entries.map((e) => {
    if (e.metal === 'GOLD') goldMg += e.fineMg;
    if (e.metal === 'SILVER') silverMg += e.fineMg;
    paise += e.paise;
    return {
      id: e.id,
      date: e.businessDate.toISOString().slice(0, 10),
      type: e.type,
      metal: e.metal,
      grams: e.fineMg / 1000,
      givenGrams: e.givenMg / 1000,
      rupees: paiseToRupees(e.paise),
      rate: e.ratePaise ? paiseToRupees(e.ratePaise) : null,
      note: e.note,
      goldBalance: goldMg / 1000,
      silverBalance: silverMg / 1000,
      rupeeBalance: paiseToRupees(paise),
      reversed: reversed.has(e.id),
      canReverse: !reversed.has(e.id) && e.type !== 'REVERSAL' && e.type !== 'RETURN' && e.type !== 'CHARGE',
    };
  });

  return NextResponse.json({
    ok: true,
    data: {
      partner: {
        id: partner.id,
        name: partner.name,
        phone: partner.phone,
        city: partner.city,
        goldActualPct: Number(partner.actualPurityPct),
        goldTouchPct: Number(partner.billedTouchPct),
        silverActualPct: Number(partner.silverActualPct),
        silverTouchPct: Number(partner.silverBilledTouchPct),
      },
      balance: { goldGrams: goldMg / 1000, silverGrams: silverMg / 1000, rupees: paiseToRupees(paise) },
      entries: rows.reverse(),
      bills: bills.map((b) => ({
        id: b.id,
        billNo: b.billNo,
        vendorBillNo: b.vendorBillNo,
        date: b.businessDate.toISOString().slice(0, 10),
        lines: b.lines.map((l) => ({
          id: l.id,
          tagNo: l.tagNo,
          name: l.name,
          metal: l.metal,
          netGrams: l.netMg / 1000,
          owedGrams: l.owedFineMg / 1000,
          openGrams: l.openMg / 1000,
          uncoveredGrams: l.uncoveredMg / 1000,
          status: l.status,
        })),
      })),
    },
  });
}
