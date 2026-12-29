// Implements: FR-INV-15 | Screen: S-223 | Doc: docs/plans/2026-12-29-part1-wholesaler-metal-billing-plan.md §8
import { NextResponse } from 'next/server';
import { GirviStatus, Metal } from '@prisma/client';
import { db } from '@/server/db';
import { getSessionUser } from '@/server/auth';
import { todayInIndia } from '@/domain/dates';
import { ON_HAND_STATUSES } from '@/domain/inventory/stockState';
import { fineMg } from '@/domain/inventory/stockView';
import { effectOfMove, netPosition } from '@/domain/inventory/position';
import { parsePurityToPctAndPpt } from '@/domain/girvi/girviValuation';
import { balances } from '@/server/services/wholesaler';

export const dynamic = 'force-dynamic';

const OPEN_ORDERS = ['BOOKED', 'METAL_ISSUED', 'IN_PRODUCTION', 'HALLMARKING', 'READY_IN_SHOP'];

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  if (user.role === 'STAFF') return NextResponse.json({ ok: false, error: 'Not allowed' }, { status: 403 });

  try {
    const [rate, items, oldMetal, passedOn, karigar, deposits, orders, girvi, memo, owed, partners] = await Promise.all([
      db.rateSnapshot.findFirst({ orderBy: { effectiveAt: 'desc' } }),
      db.inventoryItem.findMany({ where: { status: { in: ON_HAND_STATUSES as never }, ownership: 'OWNED' }, select: { metal: true, netWeightMg: true, purityPpt: true } }),
      db.oldGoldItem.findMany({ where: { status: { in: ['IN_SCRAP_LOCKER', 'SENT_TO_REFINERY'] } }, select: { metal: true, fineWeightMg: true } }),
      db.supplierEntry.groupBy({ by: ['metal'], where: { source: 'OLD_METAL' }, _sum: { givenMg: true } }),
      db.metalIssueLedger.findMany({
        where: { jobCard: { status: { in: ['ISSUED', 'IN_FABRICATION'] } } },
        select: { metal: true, direction: true, fineWeightMg: true },
      }),
      db.customerMetalCredit.groupBy({ by: ['metal'], where: { status: 'ACTIVE' }, _sum: { balanceFineMg: true } }),
      db.customOrder.findMany({ where: { status: { in: OPEN_ORDERS }, lockedRatePaisePerGram: { not: null } }, select: { metal: true, targetGrossWeightMg: true, targetPurityPpt: true } }),
      db.girviItem.findMany({
        where: { isReleased: false, girviLoan: { status: { in: [GirviStatus.ACTIVE, GirviStatus.PARTIAL, GirviStatus.OVERDUE] } } },
        select: { metal: true, netWeightMg: true, purity: true },
      }),
      db.memoInLine.findMany({ where: { status: { in: ['RECEIVED', 'ON_HOLD'] } }, select: { metal: true, netMg: true, testedPurityPpt: true, statedPurityPpt: true } }),
      balances(db),
      db.tradePartner.findMany({ where: { partnerType: 'WHOLESALER' }, select: { id: true, name: true } }),
    ]);

    const sum = <T,>(rows: T[], mg: (r: T) => number) => rows.reduce((n, r) => n + mg(r), 0);
    const metals = (['GOLD', 'SILVER'] as const).map((metal) => {
      const spotPaise = metal === 'GOLD' ? rate?.gold24Paise : rate?.silver999Paise;
      const balance = (id: string) => (metal === 'GOLD' ? owed.get(id)?.goldMg : owed.get(id)?.silverMg) ?? 0;
      const vendors = partners.map((p) => ({ id: p.id, name: p.name, mg: balance(p.id) })).filter((v) => v.mg !== 0);
      const parts = {
        stockMg: sum(items.filter((i) => i.metal === metal), (i) => fineMg(i.netWeightMg, i.purityPpt)),
        oldMetalMg: Math.max(0, sum(oldMetal.filter((i) => i.metal === metal), (i) => i.fineWeightMg) - (passedOn.find((p) => p.metal === metal)?._sum.givenMg ?? 0)),
        karigarMg: Math.max(0, sum(karigar.filter((k) => k.metal === metal), (k) => (k.direction === 'OUT' ? k.fineWeightMg : -k.fineWeightMg))),
        advanceMg: sum(vendors.filter((v) => v.mg < 0), (v) => -v.mg),
        owedMg: sum(vendors.filter((v) => v.mg > 0), (v) => v.mg),
        customerDepositMg: Number(deposits.find((d) => d.metal === (metal as Metal))?._sum.balanceFineMg ?? 0n),
        ordersMg: sum(orders.filter((o) => o.metal === metal), (o) => fineMg(o.targetGrossWeightMg, o.targetPurityPpt)),
      };
      const position = netPosition(parts);
      return {
        metal,
        ...parts,
        ...position,
        ratePerGram: spotPaise ? Number(spotPaise) / 100 : null,
        valueRupees: spotPaise ? Math.round((position.netMg * Number(spotPaise)) / 100_000) : null,
        effectOf100: effectOfMove(position.netMg, 100),
        heldForOthers: {
          girviMg: sum(girvi.filter((g) => g.metal === metal), (g) => fineMg(g.netWeightMg, parsePurityToPctAndPpt(g.purity, metal).purityPpt)),
          memoMg: sum(memo.filter((m) => m.metal === metal), (m) => fineMg(m.netMg, m.testedPurityPpt ?? m.statedPurityPpt)),
        },
        vendors: vendors.filter((v) => v.mg > 0).sort((a, b) => b.mg - a.mg),
      };
    });

    // One point a day, so the trend can be seen
    const today = new Date(todayInIndia());
    for (const m of metals) {
      const data = {
        physicalStockFineMg: BigInt(m.haveMg),
        unfixedCustomerAdvanceFineMg: BigInt(m.customerDepositMg),
        netOpenPositionFineMg: BigInt(m.netMg),
        spotRatePaisePerGram: BigInt(Math.round((m.ratePerGram ?? 0) * 100)),
      };
      const existing = await db.positionSnapshot.findFirst({ where: { metal: m.metal, snapshotAt: { gte: today } } });
      if (existing) await db.positionSnapshot.update({ where: { id: existing.id }, data });
      else await db.positionSnapshot.create({ data: { metal: m.metal, ...data } });
    }
    const history = await db.positionSnapshot.findMany({ orderBy: { snapshotAt: 'desc' }, take: 60 });

    return NextResponse.json({
      ok: true,
      data: {
        metals,
        history: history.reverse().map((h) => ({ date: h.snapshotAt.toISOString().slice(0, 10), metal: h.metal, netGrams: Number(h.netOpenPositionFineMg) / 1000 })),
      },
    });
  } catch (error) {
    console.error('Metal position error:', error);
    return NextResponse.json({ ok: false, error: 'Failed to work out the metal position' }, { status: 500 });
  }
}
