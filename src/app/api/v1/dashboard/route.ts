// Dashboard Summary API — aggregates real KPIs from all modules
// Implements: FR-DSH-01 | Doc: 03_TECH §6

import { addDays } from '@/domain/dates';
import { udhariDue } from '@/server/services/udhariDue';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { todayInIndia } from '@/server/services/dayClose';

export const dynamic = 'force-dynamic';

const weekday = (d: Date) => d.toLocaleDateString('en-IN', { weekday: 'short', timeZone: 'UTC' });

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const isStaff = user.role === 'STAFF';

    // ── Date helpers (Clean UTC Midnight for MySQL @db.Date) ─────────────────
    const todayStr = todayInIndia(); // India time: after midnight is already the new day
    const todayStart = new Date(`${todayStr}T00:00:00.000Z`);

    const sevenDaysAgo = new Date(`${addDays(todayStr, -6)}T00:00:00.000Z`);

    // ── 1. Today's sales (Sale model, totalPaise field) ──────────────────────
    const todaySales = await db.sale.aggregate({
      where: {
        status: { not: 'CANCELLED' },
        date: { gte: todayStart },
      },
      _sum: { totalPaise: true },
      _count: { _all: true },
    });

    // ── 2. Active Khata / Credit outstanding — from live CustomerCredit open accounts
    const openCredits = await db.customerCredit.findMany({
      where: { status: { in: ['OPEN', 'PARTIAL', 'OVERDUE'] } },
      include: { payments: true },
    });
    const creditOutstandingPaise = openCredits.reduce(
      (s, c) => s + udhariDue(c, todayStr).totalPaise,
      0n
    );
    const creditCustomerCount = new Set(openCredits.map((c) => c.customerId)).size;

    // ── 3. Active girvi + Active Vendor Girvi (Re-Pledge) ───────────────────
    const [girviActive, repledgeActive] = await Promise.all([
      db.girviLoan.aggregate({
        where: { status: { in: ['ACTIVE', 'PARTIAL', 'OVERDUE'] } },
        _sum: { principalPaise: true },
        _count: { _all: true },
      }),
      db.repledgeLoan.findMany({
        where: { status: { in: ['ACTIVE', 'PARTIAL'] } },
        include: {
          links: {
            where: { returnedOn: null },
            select: { allocatedPrincipalPaise: true },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    let vendorPrincipalPaise = 0n;
    let vendorPacketsOut = 0;
    let vendorMonthlyIntPaise = 0n;
    const vendorMap = new Map<string, { vendorId: string; lots: number; packets: number; principalPaise: bigint }>();
    for (const rl of repledgeActive) {
      vendorPrincipalPaise += rl.principalPaise;
      vendorPacketsOut += rl.links.length;
      vendorMonthlyIntPaise += BigInt(Math.round((Number(rl.principalPaise) * rl.rateBp) / 10000));
      const cur = vendorMap.get(rl.vendorId) || { vendorId: rl.vendorId, lots: 0, packets: 0, principalPaise: 0n };
      cur.lots += 1;
      cur.packets += rl.links.length;
      cur.principalPaise += rl.principalPaise;
      vendorMap.set(rl.vendorId, cur);
    }

    // ── 4. Total inventory value (using latest rate snapshot) ────────────────
    const latestSnapshot = await db.rateSnapshot.findFirst({
      orderBy: { effectiveAt: 'desc' },
    });
    const goldRate24 = latestSnapshot?.gold24Paise ?? null;
    const silverRate = latestSnapshot?.silver999Paise ?? null;

    const stockItems = await db.inventoryItem.findMany({
      where: { status: 'IN_STOCK' },
      select: { metal: true, purityPpt: true, netWeightMg: true, quantity: true },
    });

    let vaultValuePaise = BigInt(0);
    let totalStockCount = 0;
    let totalGoldWeightMg = 0;
    let totalSilverWeightMg = 0;
    for (const item of stockItems) {
      totalStockCount += item.quantity;
      if (item.metal === 'GOLD') totalGoldWeightMg += item.netWeightMg;
      else if (item.metal === 'SILVER') totalSilverWeightMg += item.netWeightMg;
      const rate = item.metal === 'GOLD' ? goldRate24 : silverRate;
      if (!rate) continue;
      const fineMg = BigInt(Math.round((item.netWeightMg * item.purityPpt) / 1000));
      vaultValuePaise += (fineMg * rate) / BigInt(1000);
    }

    // ── 5. Sales trend — last 7 days ─────────────────────────────────────────
    const recentSales = await db.sale.findMany({
      where: {
        status: { not: 'CANCELLED' },
        date: { gte: sevenDaysAgo },
      },
      select: { date: true, totalPaise: true, discountPaise: true },
    });

    const dayMap: Record<string, { revenue: number }> = {};
    for (let i = 6; i >= 0; i--) {
      const key = weekday(new Date(addDays(todayStr, -i)));
      dayMap[key] = { revenue: 0 };
    }
    for (const sale of recentSales) {
      const key = weekday(sale.date);
      if (dayMap[key]) {
        dayMap[key].revenue += Number(sale.totalPaise) / 100;
      }
    }
    const salesTrend = Object.entries(dayMap).map(([name, v]) => ({
      name,
      Revenue: Math.round(v.revenue),
    }));

    // ── 6. Category breakdown for pie chart ──────────────────────────────────
    const categoryGroups = await db.inventoryItem.groupBy({
      by: ['category'],
      where: { status: 'IN_STOCK' },
      _sum: { quantity: true },
      orderBy: { _sum: { quantity: 'desc' } },
      take: 6,
    });
    const categoryData = categoryGroups.map((g) => ({ name: g.category, value: g._sum.quantity ?? 0 }));

    // ── 7. Rates from dailyRate or latest available snapshot ──────────────────
    let rates = await db.dailyRate.findMany({
      where: { date: todayStart },
      orderBy: [{ metal: 'asc' }, { purityPpt: 'desc' }],
    });

    const isTodayRates = rates.length > 0;

    // If today's rates haven't been entered yet, load the latest recorded rates
    if (!isTodayRates) {
      const latestDaily = await db.dailyRate.findFirst({
        orderBy: { date: 'desc' },
      });
      if (latestDaily) {
        rates = await db.dailyRate.findMany({
          where: { date: latestDaily.date },
          orderBy: [{ metal: 'asc' }, { purityPpt: 'desc' }],
        });
      }
    }

    // ── 8. Recent customers ──────────────────────────────────────────────────
    const recentCustomerCount = await db.customer.count();
    const vendors = await db.tradePartner.findMany({
      where: { id: { in: [...vendorMap.keys()] } },
      select: { id: true, name: true },
    });
    const vendorName = (id: string) => vendors.find((v) => v.id === id)?.name ?? id;

    return NextResponse.json({
      ok: true,
      data: {
        todaySalesAmountPaise: (todaySales._sum.totalPaise ?? BigInt(0)).toString(),
        todaySalesCount: todaySales._count._all,
        creditOutstandingPaise: creditOutstandingPaise.toString(),
        creditCustomerCount,
        girviPrincipalPaise: (girviActive._sum.principalPaise ?? BigInt(0)).toString(),
        girviCount: girviActive._count._all,
        vendorGirvi: {
          activeLotsCount: repledgeActive.length,
          packetsOutCount: vendorPacketsOut,
          vendorPrincipalPaise: vendorPrincipalPaise.toString(),
          vendorMonthlyIntPaise: vendorMonthlyIntPaise.toString(),
          topVendors: Array.from(vendorMap.values()).slice(0, 4).map((v) => ({
            vendorId: v.vendorId,
            name: vendorName(v.vendorId),
            lots: v.lots,
            packets: v.packets,
            principalPaise: v.principalPaise.toString(),
          })),
        },
        vaultValuePaise: goldRate24 && silverRate ? vaultValuePaise.toString() : null,
        totalStockCount,
        totalGoldWeightGrams: (totalGoldWeightMg / 1000).toFixed(2),
        totalSilverWeightGrams: (totalSilverWeightMg / 1000).toFixed(2),
        totalCustomers: recentCustomerCount,
        salesTrend,
        categoryData,
        rates: rates.map((r) => ({
          id: r.id,
          metal: r.metal,
          purityPpt: r.purityPpt,
          rateRupeesPerGram: Number(r.ratePaisePerGram) / 100,
        })),
        isRatesSetToday: isTodayRates,
        isStaff,
      },
    });
  } catch (error: any) {
    console.error('[/api/v1/dashboard] error:', error);
    return NextResponse.json({ ok: false, error: error.message ?? 'Failed to load dashboard' }, { status: 500 });
  }
}
