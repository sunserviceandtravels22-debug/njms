// Implements: FR-REP-03 | Screen: S-55 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §6
// The payments made on a vendor lot, and reversing one with its opposite lines.
import { NextRequest, NextResponse } from 'next/server';
import { Direction, LocationType, PayRefType } from '@prisma/client';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { guard } from '@/server/guard';
import { PinGate } from '@/server/auth/pinGate';
import { todayInIndia } from '@/domain/dates';
import { GlPostingService } from '@/server/services/glPosting';
import { glAccountForPayMode } from '@/server/services/girviCompliance';
import { principalPaid, vendorPayments } from '@/server/services/vendorInterest';
import { writeLog } from '@/server/services/activityLog';

export const dynamic = 'force-dynamic';

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  const rows = await db.repledgeSettlement.findMany({ where: { loanId: params.id }, orderBy: { createdAt: 'desc' } });
  return NextResponse.json({
    ok: true,
    data: rows.map((r) => ({
      id: r.id,
      voucherNo: r.voucherNo,
      date: r.settledOn.toISOString().slice(0, 10),
      paidRupees: Number(r.paidPaise) / 100,
      mode: r.mode,
      reversed: r.status === 'REVERSED',
      packets: ((r.paymentIds as { links?: string[] } | null)?.links ?? []).length,
    })),
  });
}

async function handlePOST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    const body = await req.json();
    const reason = String(body.reason || '').trim();
    if (!reason) return NextResponse.json({ ok: false, error: 'Say why this payment is being reversed' }, { status: 400 });
    if (user.role !== 'OWNER') {
      const pin = await PinGate.authorize({ currentUser: user as any, requiredTier: 'MANAGER', pin: body.pin });
      if (!pin.authorized) return NextResponse.json({ ok: false, error: pin.error || 'A manager PIN is needed to reverse' }, { status: 403 });
    }

    const [loan, settlement] = await Promise.all([
      db.repledgeLoan.findUnique({ where: { id: params.id }, include: { links: true } }),
      db.repledgeSettlement.findUnique({ where: { id: String(body.settlementId || '') } }),
    ]);
    if (!loan || !settlement || settlement.loanId !== loan.id) return NextResponse.json({ ok: false, error: 'Payment not found' }, { status: 404 });
    if (settlement.status === 'REVERSED') return NextResponse.json({ ok: false, error: 'This payment was already reversed' }, { status: 409 });

    const kept = settlement.paymentIds as { payments?: string[]; links?: string[] } | null;
    // Payments entered before the ids were kept are found by their day and time
    const rows = await db.payment.findMany({
      where: kept?.payments
        ? { id: { in: kept.payments } }
        : {
            refType: PayRefType.REPLEDGE,
            refId: loan.id,
            direction: Direction.OUT,
            businessDate: settlement.settledOn,
            createdAt: { gte: settlement.createdAt, lte: new Date(settlement.createdAt.getTime() + 15_000) },
          },
    });
    if (rows.reduce((n, r) => n + r.amountPaise, 0n) !== settlement.paidPaise) {
      return NextResponse.json({ ok: false, error: 'The money lines of this payment could not be matched. Nothing was changed.' }, { status: 409 });
    }

    const today = new Date(todayInIndia());
    await db.$transaction(async (tx) => {
      const claimed = await tx.repledgeSettlement.updateMany({ where: { id: settlement.id, status: { not: 'REVERSED' } }, data: { status: 'REVERSED' } });
      if (claimed.count !== 1) throw new Error('This payment was already reversed');

      for (const row of rows) {
        await tx.payment.create({
          data: {
            businessDate: today,
            refType: row.refType,
            refId: row.refId,
            direction: Direction.IN,
            flowKind: row.flowKind,
            mode: row.mode,
            amountPaise: row.amountPaise,
            fundAccountId: row.fundAccountId,
            reversedOfId: row.id,
            note: `${settlement.voucherNo} reversed: ${reason}`.slice(0, 255),
            createdById: user.id,
          },
        });
      }
      if (rows.length) {
        const principal = principalPaid(rows);
        const interest = settlement.paidPaise - principal;
        await GlPostingService.postJournalEntry(tx, {
          journalDate: today,
          refType: 'REPLEDGE_REVERSAL',
          refId: settlement.voucherNo,
          narration: `Vendor payment ${settlement.voucherNo} reversed: ${reason}`,
          createdById: user.id,
          lines: [
            ...rows.map((r) => ({ accountCode: glAccountForPayMode(r.mode), debitPaise: r.amountPaise, creditPaise: 0n })),
            ...(principal > 0n ? [{ accountCode: '2005', debitPaise: 0n, creditPaise: principal }] : []),
            ...(interest > 0n ? [{ accountCode: '4004', debitPaise: 0n, creditPaise: interest }] : []),
          ],
        });
      }

      // Packets go back to "with the vendor" only if they really are
      const links = loan.links.filter((l) => kept?.links?.includes(l.id));
      if (body.packetsStillWithVendor === true && links.length) {
        const gone = await tx.girviLoan.findFirst({ where: { id: { in: links.map((l) => l.girviId) }, handoverState: 'SETTLED' } });
        if (gone) throw new Error(`${gone.loanNo} has already been handed back to the customer`);
        const vendorPlace = await tx.storageLocation.findFirst({ where: { type: LocationType.VENDOR, active: true } });
        for (const link of links) {
          await tx.repledgeLink.update({ where: { id: link.id }, data: { status: 'ACTIVE', returnedOn: null } });
          if (vendorPlace) await tx.girviItem.updateMany({ where: { girviLoanId: link.girviId, isReleased: false }, data: { locationId: vendorPlace.id } });
        }
      }

      const [paid, returned] = await Promise.all([
        vendorPayments(tx, [loan.id]),
        tx.repledgeLink.count({ where: { loanId: loan.id, returnedOn: { not: null } } }),
      ]);
      await tx.repledgeLoan.update({ where: { id: loan.id }, data: { status: paid.length || returned ? 'PARTIAL' : 'ACTIVE', closedAt: null } });

      await writeLog({
        tx,
        userId: user.id,
        module: 'REPLEDGE',
        entityType: 'REPLEDGE_LOAN',
        entityId: loan.id,
        action: 'VENDOR_PAYMENT_REVERSED',
        severity: 'WARN',
        reasonText: reason,
        after: { loanNo: loan.loanNo, voucherNo: settlement.voucherNo, paidPaise: settlement.paidPaise.toString() },
      });
    });

    return NextResponse.json({ ok: true, message: `${settlement.voucherNo} reversed` });
  } catch (error: any) {
    console.error('Reverse vendor payment error:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Could not reverse. Nothing was changed.' }, { status: 500 });
  }
}

export const POST = guard('VENDOR_SETTLE', handlePOST, { once: true });
