// Implements: FR-INV-05 | Screen: S-20 | Doc: docs/plans/2026-12-29-part5-inventory.md §2.1, §2.5
// Where the stock is, what it is made of, how old it is, and every movement in a period.
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { paiseToRupees } from '@/domain/money';
import { monthStart, todayInIndia } from '@/domain/dates';
import { ON_HAND_STATUSES } from '@/domain/inventory/stockState';
import { AGE_BUCKETS, ageBucket, ageDays, fineMg, stockTotals } from '@/domain/inventory/stockView';
import { canSeeCost } from '@/server/permissions';

export const dynamic = 'force-dynamic';

const grams = (mg: number) => mg / 1000;

export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  const seesCost = canSeeCost(user.role);
  const { searchParams } = new URL(req.url);
  const to = searchParams.get('to') || todayInIndia();
  const from = searchParams.get('from') || monthStart(to);

  const [items, rate, moves, before, rules] = await Promise.all([
    db.inventoryItem.findMany({ where: { status: { in: ON_HAND_STATUSES as never } } }),
    db.rateSnapshot.findFirst({ orderBy: { effectiveAt: 'desc' } }),
    db.stockMovement.findMany({ where: { businessDate: { gte: new Date(from), lte: new Date(to) } }, orderBy: [{ businessDate: 'desc' }, { createdAt: 'desc' }], take: 500 }),
    db.stockMovement.groupBy({ by: ['metal'], where: { businessDate: { lt: new Date(from) } }, _sum: { pieces: true, netMg: true, fineMg: true } }),
    db.setting.findUnique({ where: { key: 'shop.rules' } }),
  ]);
  const inPeriod = await db.stockMovement.groupBy({
    by: ['metal'],
    where: { businessDate: { gte: new Date(from), lte: new Date(to) } },
    _sum: { pieces: true, netMg: true, fineMg: true },
  });

  const totals = stockTotals(items);
  const rateOf = (metal: string) => (metal === 'GOLD' ? rate?.gold24Paise : metal === 'SILVER' ? rate?.silver999Paise : null);
  let valuePaise = 0n;
  for (const i of items) {
    const perGram = rateOf(i.metal);
    if (perGram) valuePaise += (BigInt(fineMg(i.netWeightMg, i.purityPpt)) * perGram) / 1000n;
  }

  const group = (keyOf: (i: (typeof items)[number]) => string) => {
    const map = new Map<string, typeof items>();
    for (const i of items) map.set(keyOf(i), [...(map.get(keyOf(i)) ?? []), i]);
    return [...map].map(([key, list]) => {
      const t = stockTotals(list);
      return { key, pieces: t.pieces, netGrams: grams(t.netMg), costRupees: seesCost ? paiseToRupees(t.costPaise) : null };
    });
  };
  const ageing = group((i) => ageBucket(ageDays(i.createdAt)));
  const reorder = ((rules?.value as { reorder?: Record<string, number> } | null)?.reorder ?? {}) as Record<string, number>;

  return NextResponse.json({
    ok: true,
    data: {
      totals: {
        pieces: totals.pieces,
        goldFineGrams: grams(totals.goldFineMg),
        silverFineGrams: grams(totals.silverFineMg),
        costRupees: seesCost ? paiseToRupees(totals.costPaise) : null,
        withoutCost: totals.withoutCost,
        // No rate entered means no value, never a made-up one
        valueRupees: seesCost && rate ? paiseToRupees(valuePaise) : null,
      },
      places: group((i) => i.status).sort((a, b) => b.pieces - a.pieces),
      categories: group((i) => `${i.category}|${i.metal}`)
        .map((c) => ({ ...c, category: c.key.split('|')[0], metal: c.key.split('|')[1], low: c.pieces < (reorder[c.key.split('|')[0]] ?? 0) }))
        .sort((a, b) => b.netGrams - a.netGrams),
      ageing: AGE_BUCKETS.map((b) => ({ ...(ageing.find((a) => a.key === b.key) ?? { key: b.key, pieces: 0, netGrams: 0, costRupees: seesCost ? 0 : null }), label: b.label })),
      attention: {
        noPhoto: items.filter((i) => !i.photoUrl).length,
        noHuid: items.filter((i) => i.metal === 'GOLD' && !i.huid).length,
        noCost: totals.withoutCost,
        old: items.filter((i) => ageDays(i.createdAt) > 365).length,
      },
      movements: {
        from,
        to,
        // Opening plus what came in, less what went out, is what is left at the end
        summary: (['GOLD', 'SILVER'] as const).map((metal) => {
          const open = before.find((b) => b.metal === metal)?._sum;
          const change = inPeriod.find((p) => p.metal === metal)?._sum;
          return {
            metal,
            openingPieces: open?.pieces ?? 0,
            openingGrams: grams(open?.netMg ?? 0),
            changePieces: change?.pieces ?? 0,
            changeGrams: grams(change?.netMg ?? 0),
            closingPieces: (open?.pieces ?? 0) + (change?.pieces ?? 0),
            closingGrams: grams((open?.netMg ?? 0) + (change?.netMg ?? 0)),
          };
        }),
        rows: moves.map((m) => ({
          id: m.id,
          date: m.businessDate.toISOString().slice(0, 10),
          itemId: m.itemId,
          tagNo: m.tagNo,
          name: m.name,
          type: m.type,
          pieces: m.pieces,
          netGrams: grams(m.netMg),
          reason: m.reason,
        })),
      },
    },
  });
}
