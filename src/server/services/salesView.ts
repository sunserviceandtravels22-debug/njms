// Implements: FR-SAL-09 | Screen: S-33 | Doc: docs/plans/2026-12-29-part7-sales-history.md §5
// One reading of the bills, used by the Sales page and its summary so they agree.
import type { Prisma, Role } from '@prisma/client';
import { db } from '@/server/db';
import { paiseToRupees } from '@/domain/money';
import { billProfit } from '@/domain/reports/profit';
import { isReturned } from '@/server/services/saleReversal';

export interface SalesFilters {
  from?: string;
  to?: string;
  search?: string;
  status?: string;
  returns?: string; // 1: only bills with something returned
  paid?: string; // paid | unpaid
  gst?: string; // gst | nongst
  metal?: string;
  mode?: string; // CASH | UPI | CARD | BANK | UDHARI
}

export async function readBills(filters: SalesFilters, role: Role) {
  const where: Prisma.SaleWhereInput = {};
  if (filters.from || filters.to) {
    where.date = { ...(filters.from ? { gte: new Date(filters.from) } : {}), ...(filters.to ? { lte: new Date(filters.to) } : {}) };
  }
  if (filters.status) where.status = filters.status as Prisma.SaleWhereInput['status'];
  else if (filters.returns === '1') where.status = { in: ['RETURNED', 'PARTIAL_RETURN'] };
  if (filters.gst === 'gst') where.gstPaise = { gt: 0 };
  if (filters.gst === 'nongst') where.gstPaise = 0;
  if (filters.metal) where.items = { some: { metal: filters.metal as 'GOLD' | 'SILVER' } };
  const q = filters.search?.trim();
  if (q) {
    where.OR = [
      { invoiceNo: { contains: q } },
      { customer: { name: { contains: q } } },
      { customer: { phone: { contains: q } } },
      { items: { some: { OR: [{ tagNo: { contains: q } }, { name: { contains: q } }, { huid: { contains: q } }] } } },
    ];
  }

  const sales = await db.sale.findMany({ where, include: { customer: true, items: true }, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }] });
  const [payments, credits] = await Promise.all([
    db.payment.findMany({
      where: { refType: 'SALE', refId: { in: sales.map((s) => s.invoiceNo) } },
      select: { refId: true, mode: true, direction: true, amountPaise: true },
    }),
    db.customerCredit.findMany({ where: { saleId: { in: sales.map((s) => s.id) } }, select: { saleId: true, outstandingPrincipalPaise: true } }),
  ]);
  const seesProfit = role === 'OWNER';

  const bills = sales.map((s) => {
    const own = payments.filter((p) => p.refId === s.invoiceNo);
    const received = own.reduce((n, p) => n + (p.direction === 'IN' ? p.amountPaise : -p.amountPaise), 0n);
    const due = credits.filter((c) => c.saleId === s.id).reduce((n, c) => n + c.outstandingPrincipalPaise, 0n);
    const kept = s.items.filter((i) => !isReturned(i));
    const cancelled = s.status === 'CANCELLED';
    const profit = cancelled
      ? null
      : billProfit({
          taxablePaise: s.taxablePaise,
          serviceChargePaise: s.serviceChargePaise,
          items: s.items.map((i) => ({ totalPaise: i.totalPaise, costPaise: i.costPaise, returned: isReturned(i) })),
        });
    const modes = [...new Set(own.filter((p) => p.direction === 'IN').map((p) => p.mode as string))];
    if (due > 0n) modes.push('UDHARI');

    return {
      id: s.id,
      invoiceNo: s.invoiceNo,
      date: s.date.toISOString().slice(0, 10),
      createdAt: s.createdAt.toISOString(),
      status: s.status,
      gst: s.gstPaise > 0n,
      createdById: s.createdById,
      customer: s.customer ? { id: s.customer.id, name: s.customer.name, phone: s.customer.phone } : null,
      items: s.items.map((i) => ({
        id: i.id,
        tagNo: i.tagNo,
        name: i.name,
        metal: i.metal,
        netGrams: i.netWeightMg / 1000,
        totalRupees: paiseToRupees(i.totalPaise),
        returned: isReturned(i),
      })),
      netGrams: kept.reduce((n, i) => n + i.netWeightMg, 0) / 1000,
      totalRupees: paiseToRupees(s.totalPaise),
      receivedRupees: paiseToRupees(received),
      dueRupees: paiseToRupees(due),
      oldGoldRupees: paiseToRupees(s.oldGoldAdjPaise),
      modes,
      profitKnown: cancelled || profit !== null,
      profitRupees: seesProfit && profit !== null ? paiseToRupees(profit) : null,
    };
  });

  return bills.filter((b) => {
    if (filters.paid === 'unpaid' && !(b.dueRupees > 0)) return false;
    if (filters.paid === 'paid' && b.dueRupees > 0) return false;
    if (filters.mode && !b.modes.includes(filters.mode)) return false;
    return true;
  });
}

export type Bill = Awaited<ReturnType<typeof readBills>>[number];

/** Totals cover every matching bill. A cancelled bill is shown but never counted. */
export function salesTotals(bills: Bill[], role: Role) {
  const counted = bills.filter((b) => b.status !== 'CANCELLED');
  const sum = (pick: (b: Bill) => number) => Math.round(counted.reduce((n, b) => n + pick(b), 0) * 100) / 100;
  const metal = (m: string) => sum((b) => b.items.filter((i) => i.metal === m && !i.returned).reduce((n, i) => n + i.netGrams, 0));
  return {
    bills: counted.length,
    valueRupees: sum((b) => b.totalRupees),
    averageRupees: counted.length ? Math.round(sum((b) => b.totalRupees) / counted.length) : 0,
    receivedRupees: sum((b) => b.receivedRupees),
    dueRupees: sum((b) => b.dueRupees),
    oldGoldRupees: sum((b) => b.oldGoldRupees),
    goldGrams: Math.round(metal('GOLD') * 1000) / 1000,
    silverGrams: Math.round(metal('SILVER') * 1000) / 1000,
    returns: bills.filter((b) => b.status === 'RETURNED' || b.status === 'PARTIAL_RETURN').length,
    profitRupees: role === 'OWNER' ? sum((b) => b.profitRupees ?? 0) : null,
    profitUnknownBills: role === 'OWNER' ? counted.filter((b) => !b.profitKnown).length : 0,
  };
}

export function salesBreakdown(bills: Bill[]) {
  const counted = bills.filter((b) => b.status !== 'CANCELLED');
  const group = (keysOf: (b: Bill) => Array<[string, number]>) => {
    const map = new Map<string, number>();
    for (const b of counted) for (const [key, value] of keysOf(b)) map.set(key, (map.get(key) ?? 0) + value);
    return [...map].map(([name, value]) => ({ name, value: Math.round(value) }));
  };
  return {
    byDay: group((b) => [[b.date, b.totalRupees]]).sort((a, b) => a.name.localeCompare(b.name)),
    // A bill paid two ways is shared equally between them in this view
    byPayment: group((b) => (b.modes.length ? b.modes : ['OTHER']).map((m) => [m, b.totalRupees / (b.modes.length || 1)])).sort((a, b) => b.value - a.value),
    byItem: group((b) => b.items.filter((i) => !i.returned).map((i) => [i.name, i.totalRupees])).sort((a, b) => b.value - a.value).slice(0, 10),
    byStaff: group((b) => [[b.createdById, b.totalRupees]]),
  };
}
