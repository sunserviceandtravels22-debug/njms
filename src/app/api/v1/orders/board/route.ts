// Implements: FR-ORD-06 | Screen: S-60 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §9.2
// Orders three ways: what needs doing, each karigar's account, and what delivered orders earned.
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { hasCapability } from '@/server/permissions';
import { todayInIndia } from '@/domain/dates';

export const dynamic = 'force-dynamic';

const iso = (d: Date) => d.toISOString().slice(0, 10);

export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  const tab = req.nextUrl.searchParams.get('tab') ?? 'todo';
  const today = todayInIndia();

  if (tab === 'karigars') {
    const cards = await db.karigarJobCard.findMany({ include: { customOrder: true }, orderBy: { issuedDate: 'desc' } });
    const names = [...new Set(cards.map((c) => c.karigarVendorId))];
    return NextResponse.json({
      ok: true,
      data: names
        .map((name) => {
          const theirs = cards.filter((c) => c.karigarVendorId === name);
          const out = theirs.filter((c) => c.status !== 'RECONCILED');
          const done = theirs.filter((c) => c.status === 'RECONCILED');
          return {
            name,
            jobsOpen: out.length,
            metalInHandGrams: out.reduce((n, c) => n + c.metalIssuedMg, 0) / 1000,
            labourPaid: theirs.reduce((n, c) => n + Number(c.totalLaborPaidPaise), 0) / 100,
            lossGrams: done.reduce((n, c) => n + (c.actualLossMg ?? 0), 0) / 1000,
            overAllowance: done.filter((c) => c.lossVariancePassed === false).length,
            jobs: theirs.slice(0, 20).map((c) => ({
              id: c.id,
              orderNo: c.customOrder.orderNo,
              title: c.customOrder.ornamentTitle,
              issued: iso(c.issuedDate),
              due: iso(c.targetCompletionDate),
              grams: c.metalIssuedMg / 1000,
              status: c.status,
              late: c.status !== 'RECONCILED' && iso(c.targetCompletionDate) < today,
            })),
          };
        })
        .sort((a, b) => b.metalInHandGrams - a.metalInHandGrams),
    });
  }

  if (tab === 'delivered') {
    if (!hasCapability(user.role, 'FINANCE_VIEW')) return NextResponse.json({ ok: false, error: 'Only the owner and managers see profit' }, { status: 403 });
    const orders = await db.customOrder.findMany({ where: { status: 'DELIVERED' }, include: { customer: true, jobCards: true }, orderBy: { updatedAt: 'desc' }, take: 100 });
    const sales = await db.sale.findMany({ where: { id: { in: orders.map((o) => o.convertedSaleId ?? '') } }, include: { items: true } });
    return NextResponse.json({
      ok: true,
      data: orders.map((o) => {
        const sale = sales.find((s) => s.id === o.convertedSaleId);
        const metal = sale?.items.reduce((n, i) => n + Number(i.costPaise ?? 0n), 0) ?? 0;
        const labour = o.jobCards.reduce((n, c) => n + Number(c.totalLaborPaidPaise), 0);
        const taxable = Number(sale?.taxablePaise ?? 0n);
        return {
          id: o.id,
          orderNo: o.orderNo,
          customer: o.customer.name,
          title: o.ornamentTitle,
          billed: Number(sale?.totalPaise ?? 0n) / 100,
          metalCost: metal / 100,
          labour: labour / 100,
          profit: metal ? (taxable - metal - labour) / 100 : null,
        };
      }),
    });
  }

  const orders = await db.customOrder.findMany({ where: { status: { notIn: ['DELIVERED', 'CANCELLED'] } }, include: { customer: true }, orderBy: { customerPromiseDate: 'asc' } });
  const week = iso(new Date(Date.parse(today) + 7 * 86_400_000));
  return NextResponse.json({
    ok: true,
    data: orders.map((o) => {
      const promised = iso(o.customerPromiseDate);
      return {
        id: o.id,
        orderNo: o.orderNo,
        customer: o.customer.name,
        phone: o.customer.phone,
        title: o.ornamentTitle,
        status: o.status,
        promised,
        advance: Number(o.advanceDepositPaise) / 100,
        group: o.status === 'READY_IN_SHOP' ? 'Ready, not collected' : promised < today ? 'Late' : promised <= week ? 'Due within 7 days' : 'Later',
      };
    }),
  });
}
