// Implements: FR-SAL-09 | Screen: S-33 | Doc: docs/plans/2026-12-29-part7-sales-history.md §2.5
// Everything about one bill: items, money, and what has been done to it.
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { paiseToRupees } from '@/domain/money';
import { isReturned } from '@/server/services/saleReversal';

export const dynamic = 'force-dynamic';

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  const owner = user.role === 'OWNER';

  const sale = await db.sale.findFirst({
    where: { OR: [{ id: params.id }, { invoiceNo: params.id }] },
    include: { items: true, customer: true },
  });
  if (!sale) return NextResponse.json({ ok: false, error: 'Bill not found' }, { status: 404 });

  const [payments, credit, log, staff] = await Promise.all([
    db.payment.findMany({ where: { refType: 'SALE', refId: sale.invoiceNo }, orderBy: { createdAt: 'asc' } }),
    db.customerCredit.findFirst({ where: { saleId: sale.id }, include: { payments: { where: { reversedAt: null } } } }),
    db.activityLog.findMany({ where: { entityId: { in: [sale.id, sale.invoiceNo] } }, orderBy: { at: 'asc' }, take: 40 }),
    db.user.findUnique({ where: { id: sale.createdById }, select: { name: true } }),
  ]);

  return NextResponse.json({
    ok: true,
    data: {
      id: sale.id,
      invoiceNo: sale.invoiceNo,
      date: sale.date.toISOString().slice(0, 10),
      status: sale.status,
      staff: staff?.name ?? '',
      customer: sale.customer ? { id: sale.customer.id, name: sale.customer.name, phone: sale.customer.phone } : null,
      totalRupees: paiseToRupees(sale.totalPaise),
      serviceRupees: paiseToRupees(sale.serviceChargePaise),
      serviceNote: sale.serviceNote,
      discountRupees: paiseToRupees(sale.discountPaise),
      gstRupees: paiseToRupees(sale.gstPaise),
      items: sale.items.map((i) => ({
        id: i.id,
        inventoryItemId: i.inventoryItemId,
        tagNo: i.tagNo,
        name: i.name.replace(/ \[RETURNED[^\]]*\]/, ''),
        metal: i.metal,
        purityPpt: i.purityPpt,
        netGrams: i.netWeightMg / 1000,
        rate: paiseToRupees(i.ratePaisePerGram),
        totalRupees: paiseToRupees(i.totalPaise),
        costRupees: owner && i.costPaise !== null ? paiseToRupees(i.costPaise) : null,
        returned: isReturned(i),
      })),
      payments: payments.map((p) => ({
        id: p.id,
        date: p.businessDate.toISOString().slice(0, 10),
        mode: p.mode,
        direction: p.direction,
        rupees: paiseToRupees(p.amountPaise),
      })),
      udhari: credit
        ? {
            creditNo: credit.creditNo,
            dueRupees: paiseToRupees(credit.outstandingPrincipalPaise),
            receipts: credit.payments.map((p) => ({ date: p.paymentDate.toISOString().slice(0, 10), rupees: paiseToRupees(p.amountPaise), mode: p.paymentMode })),
          }
        : null,
      history: log.map((l: any) => ({ at: l.at.toISOString(), action: String(l.action), reason: l.reasonText ?? '' })),
    },
  });
}
