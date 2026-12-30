import { todayInIndia } from '@/domain/dates';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { paiseToRupees, rupeesToPaise } from '@/domain/money';
import { mgToGrams } from '@/domain/weight';
import { writeLog } from '@/server/services/activityLog';
import { GlPostingService } from '@/server/services/glPosting';
import { glAccountForPayMode } from '@/server/services/girviCompliance';
import { Direction, FlowKind, PayMode, PayRefType, RecallStatus } from '@prisma/client';
import { guard } from '@/server/guard';
import { girviAccount } from '@/server/services/girviAccount';
import { GirviError, receiveGirviMoney, reverseGirviReceipt } from '@/server/services/girviReceipts';

export const dynamic = 'force-dynamic';

export type QueueUiStage =
  | 'REQUESTED'
  | 'FUNDS_ARRANGED'
  | 'VENDOR_INFORMED'
  | 'VENDOR_PAID'
  | 'ITEM_RECEIVED'
  | 'VERIFIED'
  | 'CUSTOMER_CALLED'
  | 'RELEASED'
  | 'CANCELLED';

function mapStageToRecallEnum(stage: QueueUiStage): RecallStatus {
  if (stage === 'CANCELLED') return RecallStatus.CANCELLED;
  if (stage === 'VENDOR_PAID') return RecallStatus.REPAYING;
  if (stage === 'ITEM_RECEIVED') return RecallStatus.IN_TRANSIT;
  if (['VERIFIED', 'CUSTOMER_CALLED', 'RELEASED'].includes(stage)) return RecallStatus.RECEIVED;
  return RecallStatus.REQUESTED;
}

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    // Fetch all links that have a recall workflow OR belong to active repledges (for quick queue creation)
    const links = await db.repledgeLink.findMany({
      where: {
        OR: [
          { recallStatus: { not: null } },
          { returnedOn: null, loan: { status: { in: ['ACTIVE', 'PARTIAL'] } } },
        ],
      },
      include: {
        loan: true,
      },
      orderBy: { recallRequestedAt: 'asc' },
    });

    const girviIds = Array.from(new Set(links.map((l) => l.girviId)));
    const girvis = girviIds.length
      ? await db.girviLoan.findMany({
          where: { id: { in: girviIds } },
          include: { customer: true, items: true },
        })
      : [];
    const girviMap = new Map(girvis.map((g) => [g.id, g]));

    // Pull latest queue metadata from ActivityLog for each link
    const linkIds = links.map((l) => l.id);
    const logs = linkIds.length
      ? await db.activityLog.findMany({
          where: { entityType: 'REPLEDGE_LINK', entityId: { in: linkIds } },
          orderBy: { at: 'desc' },
        })
      : [];
    const latestMetaMap = new Map<string, any>();
    for (const log of logs) {
      if (!latestMetaMap.has(log.entityId) && log.after && typeof log.after === 'object') {
        latestMetaMap.set(log.entityId, log.after);
      }
    }

    const todayStr = todayInIndia();

    const queueItems: any[] = [];
    const availableForQueue: any[] = [];

    for (const link of links) {
      const girvi = girviMap.get(link.girviId);
      const meta = latestMetaMap.get(link.id) || {};
      const itemBase = {
        linkId: link.id,
        repledgeLoanId: link.loanId,
        repledgeLoanNo: link.loan.loanNo,
        vendorId: link.loan.vendorId,
        girviId: link.girviId,
        girviLoanNo: girvi?.loanNo || '',
        customerName: girvi?.customer?.name || 'Customer',
        customerPhone: girvi?.customer?.phone || '',
        weightNetGrams: mgToGrams(link.weightNetMg),
        allocatedPrincipalRupees: paiseToRupees(link.allocatedPrincipalPaise),
        ornamentsSummary: girvi?.items.map((i) => i.ornamentType).join(', ') || '',
        returnedOn: link.returnedOn ? link.returnedOn.toISOString().split('T')[0] : null,
      };

      if (link.recallStatus && link.recallStatus !== 'CANCELLED') {
        const promisedDate = meta.promisedDate || link.recallRequestedAt?.toISOString().split('T')[0] || todayStr;
        const uiStage: QueueUiStage =
          (meta.uiStage as QueueUiStage) ||
          (link.recallStatus === 'RECEIVED'
            ? 'VERIFIED'
            : link.recallStatus === 'IN_TRANSIT'
            ? 'ITEM_RECEIVED'
            : link.recallStatus === 'REPAYING'
            ? 'VENDOR_PAID'
            : 'REQUESTED');

        const isDueToday = promisedDate === todayStr && uiStage !== 'RELEASED';
        const isLate = promisedDate < todayStr && uiStage !== 'RELEASED';

        queueItems.push({
          ...itemBase,
          recallStatus: link.recallStatus,
          uiStage,
          promisedDate,
          urgent: Boolean(meta.urgent),
          urgentReason: meta.urgentReason || null,
          quotedAmountRupees: Number(meta.quotedAmountRupees || 0),
          advanceTakenRupees: Number(meta.advanceTakenRupees || 0),
          interestStopPolicy: meta.interestStopPolicy || 'ON_HANDOVER',
          verifiedReturn: Boolean(meta.verifiedReturn || link.returnedOn),
          isDueToday,
          isLate,
          requestedAt: link.recallRequestedAt?.toISOString() || null,
        });
      } else if (!link.returnedOn && link.loan.status !== 'CLOSED') {
        availableForQueue.push(itemBase);
      }
    }

    // Order queue: urgent first, then promisedDate ascending
    queueItems.sort((a, b) => {
      if (a.urgent !== b.urgent) return a.urgent ? -1 : 1;
      return String(a.promisedDate).localeCompare(String(b.promisedDate));
    });

    // Group active requests by vendor ("One-Trip Vendor Pickup")
    const vendorTripsMap = new Map<
      string,
      { vendorId: string; count: number; totalAllocatedRupees: number; items: Array<Record<string, any>> }
    >();
    for (const q of queueItems) {
      if (q.uiStage === 'RELEASED') continue;
      const entry = vendorTripsMap.get(q.vendorId) || {
        vendorId: q.vendorId,
        count: 0,
        totalAllocatedRupees: 0,
        items: [] as Array<Record<string, any>>,
      };
      entry.count += 1;
      entry.totalAllocatedRupees += q.allocatedPrincipalRupees;
      entry.items.push({
        linkId: q.linkId,
        girviLoanNo: q.girviLoanNo,
        customerName: q.customerName,
        promisedDate: q.promisedDate,
        uiStage: q.uiStage,
        urgent: q.urgent,
      });
      vendorTripsMap.set(q.vendorId, entry);
    }

    return NextResponse.json({
      ok: true,
      data: {
        queue: queueItems,
        availableForQueue,
        vendorTrips: Array.from(vendorTripsMap.values()),
      },
    });
  } catch (error: any) {
    console.error('Waiting queue GET error:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Failed to load waiting queue' }, { status: 500 });
  }
}

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const {
      linkId,
      promisedDate,
      quotedAmountRupees = 0,
      advanceTakenRupees = 0,
      advancePayMode = 'CASH',
      urgent = false,
      urgentReason = '',
      interestStopPolicy = 'ON_HANDOVER', // ON_REQUEST | ON_PAYMENT | ON_HANDOVER
      notes = '',
    } = body;

    if (!linkId) {
      return NextResponse.json({ ok: false, error: 'Re-pledge packet linkId is required' }, { status: 400 });
    }

    const link = await db.repledgeLink.findUnique({
      where: { id: linkId },
      include: { loan: true },
    });
    if (!link) return NextResponse.json({ ok: false, error: 'Re-pledge link not found' }, { status: 404 });
    if (link.returnedOn) {
      return NextResponse.json({ ok: false, error: 'Item is already returned to shop vault' }, { status: 400 });
    }

    const reqAt = new Date();
    const advanceNum = Math.max(0, parseFloat(advanceTakenRupees) || 0);
    const advancePaise = rupeesToPaise(advanceNum);
    const pm = (advancePayMode || 'CASH').toUpperCase();
    const payMode = pm === 'UPI' ? PayMode.UPI : pm === 'BANK' ? PayMode.BANK : PayMode.CASH;

    const girvi = advancePaise > 0n ? await db.girviLoan.findUnique({ where: { id: link.girviId } }) : null;
    if (advancePaise > 0n && !girvi) return NextResponse.json({ ok: false, error: 'Girvi loan not found' }, { status: 404 });
    const due = girvi ? (await girviAccount(girvi, new Date(todayInIndia()))).interestDuePaise : 0n;

    await db.$transaction(async (tx) => {
      await tx.repledgeLink.update({
        where: { id: link.id },
        data: {
          recallStatus: RecallStatus.REQUESTED,
          recallRequestedAt: reqAt,
        },
      });

      // The money comes off the customer's girvi straight away: interest first, then principal
      let advanceReceiptNo: string | null = null;
      if (girvi) {
        const interestPaise = advancePaise < due ? advancePaise : due;
        const receipt = await receiveGirviMoney(tx, {
          loan: girvi,
          interestPaise,
          principalPaise: advancePaise - interestPaise,
          interestDuePaise: due,
          mode: payMode,
          date: new Date(todayInIndia()),
          userId: user.id,
          note: 'Paid ahead for packet recall',
          whileWithVendor: true,
        });
        advanceReceiptNo = receipt.receiptNo;
      }

      await writeLog({
        module: 'REPLEDGE',
        entityType: 'REPLEDGE_LINK',
        entityId: link.id,
        action: 'WAITING_QUEUE_CREATED',
        after: {
          uiStage: 'REQUESTED',
          promisedDate: promisedDate || reqAt.toISOString().split('T')[0],
          quotedAmountRupees: parseFloat(quotedAmountRupees) || 0,
          advanceTakenRupees: advanceNum,
          advanceReceiptNo,
          urgent: Boolean(urgent),
          urgentReason: urgentReason || null,
          interestStopPolicy,
          verifiedReturn: false,
          notes,
        },
        userId: user.id,
        tx,
      });
    });

    return NextResponse.json({ ok: true, message: 'Added to Vendor Recall Waiting Queue.' });
  } catch (error: any) {
    if (error instanceof GirviError) return NextResponse.json({ ok: false, error: error.message }, { status: error.status });
    console.error('Waiting queue POST error:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Failed to add to waiting queue' }, { status: 500 });
  }
}

async function handlePATCH(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const {
      linkId,
      uiStage,
      promisedDate,
      urgent,
      urgentReason,
      refundAdvanceMode = 'CASH',
      note,
    } = body;

    if (!linkId || !uiStage) {
      return NextResponse.json({ ok: false, error: 'linkId and uiStage are required' }, { status: 400 });
    }

    const link = await db.repledgeLink.findUnique({ where: { id: linkId } });
    if (!link) return NextResponse.json({ ok: false, error: 'Link not found' }, { status: 404 });

    // Gate: Cannot mark RELEASED unless item is physically verified back in shop
    if (uiStage === 'RELEASED' && !link.returnedOn) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Release blocked: Packet must be verified back in shop (VND-06 Verify Return) before customer handover.',
        },
        { status: 409 }
      );
    }

    const prevLog = await db.activityLog.findFirst({
      where: { entityType: 'REPLEDGE_LINK', entityId: link.id },
      orderBy: { at: 'desc' },
    });
    const prevMeta = (prevLog?.after && typeof prevLog.after === 'object' ? prevLog.after : {}) as Record<
      string,
      any
    >;

    const nextEnum = mapStageToRecallEnum(uiStage as QueueUiStage);
    const now = new Date();

    await db.$transaction(async (tx) => {
      await tx.repledgeLink.update({
        where: { id: link.id },
        data: {
          recallStatus: nextEnum,
          recallReceivedAt: ['VERIFIED', 'CUSTOMER_CALLED', 'RELEASED'].includes(uiStage) ? now : link.recallReceivedAt,
        },
      });

      // Refund advance on cancellation if any was taken
      const advRupees = Number(prevMeta.advanceTakenRupees || 0);
      if (uiStage === 'CANCELLED' && advRupees > 0 && prevMeta.advanceReceiptNo) {
        // Refunding undoes the receipt, unless the customer leaves the money on the loan
        const girvi = await tx.girviLoan.findUnique({ where: { id: link.girviId } });
        const reversed = await tx.payment.count({ where: { note: { startsWith: `${prevMeta.advanceReceiptNo} reversed` } } });
        if (!body.keepAdvance && !reversed && girvi && girvi.status !== 'REDEEMED') {
          await reverseGirviReceipt(tx, {
            loanId: link.girviId,
            receiptNo: String(prevMeta.advanceReceiptNo),
            reason: 'Vendor recall cancelled',
            userId: user.id,
            refundMode: refundAdvanceMode.toUpperCase() === 'BANK' ? PayMode.BANK : PayMode.CASH,
          });
        }
      } else if (uiStage === 'CANCELLED' && advRupees > 0) {
        const advPaise = rupeesToPaise(advRupees);
        const pm = refundAdvanceMode.toUpperCase() === 'BANK' ? PayMode.BANK : PayMode.CASH;
        await tx.payment.create({
          data: {
            businessDate: now,
            refType: PayRefType.GIRVI,
            refId: link.girviId,
            direction: Direction.OUT,
            flowKind: FlowKind.REFUND,
            mode: pm,
            amountPaise: advPaise,
            createdById: user.id,
          },
        });
        await GlPostingService.postJournalEntry(tx, {
          journalDate: now,
          refType: 'WAITING_QUEUE_CANCEL_REFUND',
          refId: link.id,
          narration: `Refund release advance on cancelled waiting queue request`,
          createdById: user.id,
          lines: [
            { accountCode: '2007', debitPaise: advPaise, creditPaise: 0n },
            { accountCode: glAccountForPayMode(pm), debitPaise: 0n, creditPaise: advPaise },
          ],
        });
      }

      await writeLog({
        module: 'REPLEDGE',
        entityType: 'REPLEDGE_LINK',
        entityId: link.id,
        action: `WAITING_QUEUE_STAGE_${uiStage}`,
        after: {
          ...prevMeta,
          uiStage,
          promisedDate: promisedDate || prevMeta.promisedDate,
          urgent: urgent !== undefined ? Boolean(urgent) : prevMeta.urgent,
          urgentReason: urgentReason !== undefined ? urgentReason : prevMeta.urgentReason,
          advanceTakenRupees: uiStage === 'CANCELLED' ? 0 : prevMeta.advanceTakenRupees,
          verifiedReturn: Boolean(link.returnedOn),
          note: note || prevMeta.note,
        },
        userId: user.id,
        tx,
      });
    });

    return NextResponse.json({ ok: true, message: `Waiting queue updated to ${uiStage}.` });
  } catch (error: any) {
    console.error('Waiting queue PATCH error:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Failed to update waiting queue' }, { status: 500 });
  }
}

export const POST = guard('REPLEDGE_MANAGE', handlePOST, { once: true });
export const PATCH = guard('REPLEDGE_MANAGE', handlePATCH);
