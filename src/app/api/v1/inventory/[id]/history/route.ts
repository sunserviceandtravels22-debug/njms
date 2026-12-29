// Implements: FR-INV-13 | Screen: S-21 | Doc: docs/plans/2026-12-29-part5-inventory.md §2.3
// One item's story: where it came from, every movement, the bills it is on, and its profit.
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { paiseToRupees } from '@/domain/money';
import { canSeeCost } from '@/server/permissions';
import { lineRevenue } from '@/domain/reports/profit';

export const dynamic = 'force-dynamic';

const day = (d: Date) => d.toISOString().slice(0, 10);

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  const seesCost = canSeeCost(user.role);

  const [item, moves, lines] = await Promise.all([
    db.inventoryItem.findUnique({ where: { id: params.id } }),
    db.stockMovement.findMany({ where: { itemId: params.id }, orderBy: { createdAt: 'asc' } }),
    db.saleItem.findMany({ where: { inventoryItemId: params.id }, include: { sale: { include: { customer: true, items: true } } } }),
  ]);
  if (!item && !moves.length) return NextResponse.json({ ok: false, error: 'Item not found' }, { status: 404 });

  const billLine = item?.supplierBillLineId
    ? await db.supplierBillLine.findUnique({ where: { id: item.supplierBillLineId }, include: { bill: true } })
    : null;
  const vendor = billLine ? await db.tradePartner.findUnique({ where: { id: billLine.bill.vendorId }, select: { id: true, name: true } }) : null;
  const users = await db.user.findMany({ where: { id: { in: moves.map((m) => m.byUserId) } }, select: { id: true, name: true } });

  return NextResponse.json({
    ok: true,
    data: {
      source: billLine
        ? { vendorId: vendor?.id, vendor: vendor?.name ?? 'Wholesaler', billNo: billLine.bill.billNo, date: day(billLine.bill.businessDate), owedGrams: billLine.owedFineMg / 1000 }
        : null,
      movements: moves.reverse().map((m) => ({
        id: m.id,
        date: day(m.businessDate),
        type: m.type,
        pieces: m.pieces,
        netGrams: m.netMg / 1000,
        reason: m.reason,
        by: users.find((u) => u.id === m.byUserId)?.name ?? '',
      })),
      sales: lines.map((l) => ({
        invoiceNo: l.sale.invoiceNo,
        saleId: l.saleId,
        date: day(l.sale.date),
        status: l.sale.status,
        customer: l.sale.customer?.name ?? 'Walk-in',
        customerId: l.sale.customerId,
        netGrams: l.netWeightMg / 1000,
        soldRupees: paiseToRupees(l.totalPaise),
        costRupees: seesCost && l.costPaise !== null ? paiseToRupees(l.costPaise) : null,
        profitRupees: seesCost && l.costPaise !== null ? paiseToRupees(lineRevenue({ ...l.sale, items: l.sale.items.map((i) => ({ totalPaise: i.totalPaise, costPaise: i.costPaise, returned: false })) }, l.totalPaise) - l.costPaise) : null,
      })),
    },
  });
}
