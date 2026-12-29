// Implements: FR-PUR-01..09 | Screen: S-24 | Doc: docs/plans/2026-12-29-part1b-wholesaler-scenarios-and-wiring.md §5.3
import { NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { paiseToRupees } from '@/domain/money';
import { balances, healthCheck } from '@/server/services/wholesaler';

export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  if (user.role === 'STAFF') return NextResponse.json({ ok: false, error: 'Not allowed' }, { status: 403 });

  const [partners, owed, problems] = await Promise.all([
    db.tradePartner.findMany({ where: { partnerType: 'WHOLESALER' }, orderBy: { name: 'asc' } }),
    balances(db),
    healthCheck(db),
  ]);
  return NextResponse.json({
    ok: true,
    problems,
    data: partners.map((p) => {
      const b = owed.get(p.id);
      return {
        id: p.id,
        name: p.name,
        phone: p.phone,
        city: p.city,
        goldGrams: (b?.goldMg ?? 0) / 1000,
        silverGrams: (b?.silverMg ?? 0) / 1000,
        rupees: paiseToRupees(b?.paise ?? 0n),
      };
    }),
  });
}
