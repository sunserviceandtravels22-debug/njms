// Implements: FR-HOM-02 | Screen: S-02 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §10
// Today's figures, India time, straight from the ledgers.
import { NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { paiseToRupees } from '@/domain/money';
import { todayInIndia } from '@/server/services/dayClose';

export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  const today = new Date(todayInIndia());
  const [payments, sales, credits, oldMetal, overdueGirvi, atVendor, memoDue, lastBackup] = await Promise.all([
    db.payment.findMany({ where: { businessDate: today }, select: { direction: true, mode: true, amountPaise: true } }),
    db.sale.findMany({ where: { date: today, status: { not: 'CANCELLED' } }, include: { items: true } }),
    db.customerCredit.aggregate({ where: { agreementDate: today }, _sum: { principalPaise: true } }),
    db.oldGoldVoucher.aggregate({ where: { voucherDate: today }, _sum: { totalGoldGrossMg: true, totalSilverGrossMg: true } }),
    db.girviLoan.count({ where: { status: { in: ['ACTIVE', 'PARTIAL', 'OVERDUE'] }, dueDate: { lt: today } } }),
    db.repledgeLink.count({ where: { returnedOn: null, loan: { status: { in: ['ACTIVE', 'PARTIAL'] } } } }),
    db.memoIn.count({ where: { status: { not: 'CLOSED' }, returnByDate: { lte: new Date(today.getTime() + 3 * 86_400_000) } } }),
    db.backupAuditLog.findFirst({ where: { backupType: 'FULL_EXPORT' }, orderBy: { createdAt: 'desc' } }),
  ]);

  const net = (modes: string[]) =>
    paiseToRupees(
      payments.filter((p) => modes.includes(p.mode)).reduce((n, p) => n + (p.direction === 'IN' ? p.amountPaise : -p.amountPaise), 0n),
    );
  const grams = (metal: string) =>
    sales.flatMap((s) => s.items).filter((i) => i.metal === metal && !i.name.includes('[RETURNED')).reduce((n, i) => n + i.netWeightMg, 0) / 1000;

  return NextResponse.json({
    ok: true,
    data: {
      cashNetRupees: net(['CASH']),
      digitalNetRupees: net(['UPI', 'CARD', 'BANK']),
      bills: sales.length,
      goldGrams: grams('GOLD'),
      silverGrams: grams('SILVER'),
      gstRupees: paiseToRupees(sales.reduce((n, s) => n + s.gstPaise, 0n)),
      udhariGivenRupees: paiseToRupees(credits._sum.principalPaise ?? 0n),
      oldGoldGrams: (oldMetal._sum.totalGoldGrossMg ?? 0) / 1000,
      oldSilverGrams: (oldMetal._sum.totalSilverGrossMg ?? 0) / 1000,
      overdueGirvi,
      packetsAtVendor: atVendor,
      memoDue,
      backupDaysAgo: lastBackup ? Math.floor((Date.now() - lastBackup.createdAt.getTime()) / 86_400_000) : null,
    },
  });
}
