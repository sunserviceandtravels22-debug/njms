import { todayInIndia } from '@/domain/dates';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { GlPostingService } from '@/server/services/glPosting';
import { writeLog } from '@/server/services/activityLog';
import { paiseToRupees, rupeesToPaise } from '@/domain/money';
import { Direction, FlowKind, PayMode, PayRefType } from '@prisma/client';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

/**
 * M11 (CSH-03): UPI/Card In-Transit Settlement, Bank Statement Matching & Cheque Register
 */
export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const [pendingPayments, chequeDrafts] = await Promise.all([
      db.payment.findMany({
        where: {
          mode: { in: [PayMode.UPI, PayMode.CARD, PayMode.BANK] },
          direction: Direction.IN,
          utrChecked: false,
          reversedOfId: null,
        },
        orderBy: { businessDate: 'desc' },
        take: 100,
      }),
      db.draft.findMany({
        where: { formType: 'CHEQUE_REGISTER' },
        orderBy: { updatedAt: 'desc' },
        take: 100,
      }),
    ]);

    const now = Date.now();
    const cheques = chequeDrafts.map((d) => {
      let data: Record<string, any> = {};
      try {
        data = JSON.parse(d.payload);
      } catch {
        data = {};
      }
      const bouncedAt = data.bouncedAt ? new Date(data.bouncedAt).getTime() : null;
      const daysSinceBounce = bouncedAt ? Math.floor((now - bouncedAt) / (1000 * 60 * 60 * 24)) : null;
      const s138DeadlineUrgent =
        data.status === 'BOUNCED' && daysSinceBounce !== null && daysSinceBounce >= 0 && daysSinceBounce <= 30;
      return {
        id: d.id,
        chequeKey: d.formKey,
        ...data,
        daysSinceBounce,
        s138DeadlineUrgent,
        s138DaysLeft: daysSinceBounce !== null ? Math.max(0, 30 - daysSinceBounce) : null,
      };
    });

    return NextResponse.json({
      ok: true,
      data: {
        pendingSettlements: pendingPayments.map((p) => ({
          id: p.id,
          businessDate: p.businessDate.toISOString().split('T')[0],
          refType: p.refType,
          refId: p.refId,
          mode: p.mode,
          amountRupees: paiseToRupees(p.amountPaise),
          utr: p.utr || null,
        })),
        cheques,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message || 'Failed to load reconciliation data' }, { status: 500 });
  }
}

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { action } = body;

    if (action === 'SETTLE_PAYMENT') {
      const { paymentId, utr, gatewayChargeRupees = 0 } = body;
      if (!paymentId) return NextResponse.json({ ok: false, error: 'paymentId is required' }, { status: 400 });

      const payment = await db.payment.findUnique({ where: { id: paymentId } });
      if (!payment) return NextResponse.json({ ok: false, error: 'Payment not found' }, { status: 404 });
      if (payment.utrChecked) return NextResponse.json({ ok: false, error: 'Already reconciled' }, { status: 400 });

      const chargePaise = rupeesToPaise(Math.max(0, parseFloat(gatewayChargeRupees) || 0));
      const netBankPaise = payment.amountPaise > chargePaise ? payment.amountPaise - chargePaise : payment.amountPaise;

      await db.$transaction(async (tx) => {
        await tx.payment.update({
          where: { id: payment.id },
          data: {
            utrChecked: true,
            utrCheckedAt: new Date(),
            utrCheckedById: user.id,
            utr: utr?.trim() || payment.utr,
          },
        });

        const lines: Array<{ accountCode: string; debitPaise: bigint; creditPaise: bigint }> = [
          { accountCode: '1002', debitPaise: netBankPaise, creditPaise: 0n },
          { accountCode: '1009', debitPaise: 0n, creditPaise: payment.amountPaise },
        ];
        if (chargePaise > 0n) {
          lines.push({ accountCode: '4006', debitPaise: chargePaise, creditPaise: 0n });
        }

        await GlPostingService.postJournalEntry(tx, {
          journalDate: new Date(todayInIndia()),
          refType: 'SETTLE_TRANSIT',
          refId: payment.id,
          narration: `UPI/Card settled to Bank (${payment.refId}${utr ? `, UTR: ${utr}` : ''})`,
          createdById: user.id,
          lines,
        });
      });

      return NextResponse.json({ ok: true, message: 'Marked Settled in Bank & reconciled.' });
    }

    if (action === 'ADD_CHEQUE') {
      const { chequeNo, bankName, partyName, amountRupees, chequeDate, direction = 'IN' } = body;
      if (!chequeNo?.trim() || !partyName?.trim() || !amountRupees) {
        return NextResponse.json({ ok: false, error: 'Cheque No, Party, and Amount are required' }, { status: 400 });
      }
      const key = `CHQ-${chequeNo.trim()}-${Date.now().toString().slice(-4)}`;
      const draft = await db.draft.create({
        data: {
          userId: user.id,
          deviceId: 'CASHBOOK',
          formType: 'CHEQUE_REGISTER',
          formKey: key,
          payload: JSON.stringify({
            chequeNo: chequeNo.trim(),
            bankName: bankName?.trim() || 'Bank',
            partyName: partyName.trim(),
            amountRupees: parseFloat(amountRupees),
            chequeDate: chequeDate || todayInIndia(),
            direction,
            status: 'PENDING',
            createdAt: new Date().toISOString(),
          }),
          expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
        },
      });
      return NextResponse.json({ ok: true, message: `Cheque #${chequeNo} added as PENDING.`, data: { id: draft.id } });
    }

    if (action === 'UPDATE_CHEQUE') {
      const { id, nextStatus, bounceReason } = body;
      const draft = await db.draft.findUnique({ where: { id } });
      if (!draft) return NextResponse.json({ ok: false, error: 'Cheque entry not found' }, { status: 404 });

      const data = JSON.parse(draft.payload || '{}');
      const prevStatus = data.status;
      data.status = nextStatus;
      const now = new Date();
      if (nextStatus === 'CLEARED') data.clearedAt = now.toISOString();
      if (nextStatus === 'BOUNCED') {
        data.bouncedAt = now.toISOString();
        data.bounceReason = bounceReason || 'Dishonoured / Insufficient funds';
      }

      const amtPaise = rupeesToPaise(Number(data.amountRupees) || 0);
      await db.$transaction(async (tx) => {
        await tx.draft.update({ where: { id }, data: { payload: JSON.stringify(data) } });

        if (nextStatus === 'CLEARED' && prevStatus === 'PENDING' && amtPaise > 0n) {
          await tx.payment.create({
            data: {
              businessDate: now,
              refType: PayRefType.CASHBOOK,
              refId: data.chequeNo,
              direction: data.direction === 'OUT' ? Direction.OUT : Direction.IN,
              flowKind: data.direction === 'OUT' ? FlowKind.VENDOR_PAYMENT : FlowKind.CREDIT_COLLECTION,
              mode: PayMode.BANK,
              amountPaise: amtPaise,
              utr: data.chequeNo,
              utrChecked: true,
              utrCheckedAt: now,
              utrCheckedById: user.id,
              createdById: user.id,
            },
          });
          await GlPostingService.postJournalEntry(tx, {
            journalDate: now,
            refType: 'CHEQUE_CLEARED',
            refId: data.chequeNo,
            narration: `Cheque #${data.chequeNo} cleared (${data.partyName})`,
            createdById: user.id,
            lines:
              data.direction === 'OUT'
                ? [
                    { accountCode: '2001', debitPaise: amtPaise, creditPaise: 0n },
                    { accountCode: '1002', debitPaise: 0n, creditPaise: amtPaise },
                  ]
                : [
                    { accountCode: '1002', debitPaise: amtPaise, creditPaise: 0n },
                    { accountCode: '1005', debitPaise: 0n, creditPaise: amtPaise },
                  ],
          });
        }

        if (nextStatus === 'BOUNCED' && prevStatus === 'CLEARED' && amtPaise > 0n) {
          // Reverse previously cleared cheque and restore debtor receivable
          await GlPostingService.postJournalEntry(tx, {
            journalDate: now,
            refType: 'CHEQUE_BOUNCE_REV',
            refId: data.chequeNo,
            narration: `Cheque bounce reversal #${data.chequeNo} (${data.partyName})`,
            createdById: user.id,
            lines: [
              { accountCode: '1005', debitPaise: amtPaise, creditPaise: 0n },
              { accountCode: '1002', debitPaise: 0n, creditPaise: amtPaise },
            ],
          });
        }

        await writeLog({
          module: 'CASHBOOK',
          entityType: 'CHEQUE_REGISTER',
          entityId: id,
          action: `CHEQUE_${nextStatus}`,
          after: data,
          userId: user.id,
          tx,
        });
      });

      return NextResponse.json({
        ok: true,
        message:
          nextStatus === 'BOUNCED'
            ? 'Cheque marked BOUNCED. NI Act s.138 30-day statutory notice countdown started.'
            : `Cheque updated to ${nextStatus}.`,
      });
    }

    return NextResponse.json({ ok: false, error: 'Unsupported action' }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message || 'Reconciliation action failed' }, { status: 500 });
  }
}

export const POST = guard('CASH_ENTRY', handlePOST);
