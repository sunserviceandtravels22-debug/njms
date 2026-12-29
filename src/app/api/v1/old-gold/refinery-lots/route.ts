import { todayInIndia } from '@/domain/dates';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { safeJsonResponse } from '@/lib/json';
import { PinGate } from '@/server/auth/pinGate';
import { guard } from '@/server/guard';
import { writeAuditLog } from '@/server/audit';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const lots = await (db as any).refineryLot?.findMany({
      include: { settlement: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    }).catch(() => []);

    return safeJsonResponse({ ok: true, data: lots });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
}

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { refineryVendorId, goldGrossMg, expectedFineMg, silverGrossMg = 0, oldGoldVoucherIds = [], ownerPin } = body;

    if (!refineryVendorId || !goldGrossMg || !expectedFineMg) {
      return NextResponse.json({ ok: false, error: 'Vendor, Gross weight, and Expected fine weight are required' }, { status: 400 });
    }

    // M7 Holding Period Lock before Melting: check configurable holdDays (default 3 days)
    if (Array.isArray(oldGoldVoucherIds) && oldGoldVoucherIds.length > 0) {
      const holdSetting = await db.setting.findUnique({ where: { key: 'oldGold.holdDays' } });
      const holdDays = Number(holdSetting?.value ?? 3);
      if (holdDays > 0) {
        const cutoff = new Date(Date.now() - holdDays * 24 * 60 * 60 * 1000);
        const recentVouchers = await db.oldGoldVoucher.findMany({
          where: { id: { in: oldGoldVoucherIds }, voucherDate: { gt: cutoff } },
          select: { voucherNo: true, voucherDate: true },
        });
        if (recentVouchers.length > 0) {
          const pinRes = await PinGate.authorize({
            currentUser: user as any,
            requiredTier: 'OWNER',
            pin: ownerPin,
          });
          if (!pinRes.authorized) {
            return NextResponse.json(
              {
                ok: false,
                code: 'HOLD_PERIOD_LOCK',
                error: `Holding-period lock (${holdDays} days): ${recentVouchers.map((v) => v.voucherNo).join(', ')} bought within ${holdDays} days. Enter Owner PIN to override melt lock.`,
              },
              { status: 403 }
            );
          }
        }
      }
    }

    const year = new Date().getFullYear();
    const count = await (db as any).refineryLot?.count().catch(() => 0) || 0;
    const lotNo = `REF-${year}-${String(count + 1).padStart(4, '0')}`;

    const lot = await (db as any).refineryLot.create({
      data: {
        lotNo,
        refineryVendorId,
        dispatchDate: new Date(todayInIndia()),
        goldGrossMg: Number(goldGrossMg),
        expectedFineMg: Number(expectedFineMg),
        silverGrossMg: Number(silverGrossMg),
        status: 'DISPATCHED',
        createdById: user.id,
      },
    });

    await writeAuditLog({ userId: user.id, action: 'REFINERY_LOT_SENT', entity: 'RefineryLot', entityId: String((lot as { id: string }).id), after: { sent: true } });
    return safeJsonResponse({ ok: true, data: lot });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
}

export const POST = guard('PURCHASE_WRITE', handlePOST, { once: true });
