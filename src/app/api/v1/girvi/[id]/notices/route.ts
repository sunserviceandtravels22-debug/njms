import { todayInIndia } from '@/domain/dates';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { writeLog } from '@/server/services/activityLog';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const notices = await (db as any).girviNotice.findMany({
      where: { loanId: params.id },
      orderBy: { sentDate: 'asc' },
    });

    const hasNotice1 = notices.some((n: any) => n.noticeType === 'NOTICE_1_REMINDER');
    const hasNotice2 = notices.some((n: any) => n.noticeType === 'NOTICE_2_DEMAND');
    const hasNotice3 = notices.some((n: any) => n.noticeType === 'NOTICE_3_AUCTION_FINAL');
    const noticeCount = notices.length;
    const eligibleForAuction = hasNotice3 || noticeCount >= 3;

    return NextResponse.json({
      ok: true,
      data: notices,
      compliance: {
        noticeCount,
        hasNotice1,
        hasNotice2,
        hasNotice3,
        eligibleForAuction,
        nextRequiredNotice: !hasNotice1
          ? 'NOTICE_1_REMINDER'
          : !hasNotice2
          ? 'NOTICE_2_DEMAND'
          : !hasNotice3
          ? 'NOTICE_3_AUCTION_FINAL'
          : null,
      },
    });
  } catch (error: any) {
    console.error('List Girvi Notices Error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to list notices' },
      { status: 500 }
    );
  }
}

async function handlePOST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { noticeType, trackingNo, sentDate, slaBreachDate } = body;

    if (!noticeType) {
      return NextResponse.json({ ok: false, error: 'noticeType is required' }, { status: 400 });
    }

    const loan = await db.girviLoan.findUnique({
      where: { id: params.id },
      include: { customer: true },
    });

    if (!loan) {
      return NextResponse.json({ ok: false, error: 'Girvi loan not found' }, { status: 404 });
    }

    const sent = sentDate ? new Date(sentDate) : new Date(todayInIndia());
    // Default 14-day SLA deadline for statutory borrower response
    const sla = slaBreachDate
      ? new Date(slaBreachDate)
      : new Date(sent.getTime() + 14 * 24 * 60 * 60 * 1000);

    const notice = await db.$transaction(async (tx) => {
      const createdNotice = await (tx as any).girviNotice.create({
        data: {
          loanId: loan.id,
          noticeType,
          sentDate: sent,
          trackingNo: trackingNo || null,
          slaBreachDate: sla,
          createdById: user.id,
        },
      });

      await writeLog({
        module: 'GIRVI',
        entityType: 'GIRVI_LOAN',
        entityId: loan.id,
        action: 'NOTICE_ISSUED',
        after: {
          noticeType,
          trackingNo,
          sentDate: sent.toISOString(),
          slaBreachDate: sla.toISOString(),
        },
        userId: user.id,
        tx,
      });

      return createdNotice;
    });

    return NextResponse.json({
      ok: true,
      message: `Statutory notice ${noticeType} registered successfully`,
      data: notice,
    });
  } catch (error: any) {
    console.error('Create Girvi Notice Error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to record statutory notice' },
      { status: 500 }
    );
  }
}

export const POST = guard('GIRVI_CREATE', handlePOST);
