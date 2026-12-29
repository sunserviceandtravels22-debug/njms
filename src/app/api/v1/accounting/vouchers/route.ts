import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { assertCapability } from '@/server/permissions';
import { db } from '@/server/db';
import { rupeesToPaise } from '@/domain/money';
import {
  GlPostingService,
  CONTROL_LEDGER_CODES,
} from '@/server/services/glPosting';
import { PinGate } from '@/server/auth/pinGate';
import { writeLog } from '@/server/services/activityLog';
import { safeJsonResponse } from '@/lib/json';
import { guard } from '@/server/guard';
import { dayNumber } from '@/server/services/numbers';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    await GlPostingService.ensureChartOfAccounts();

    const { searchParams } = new URL(req.url);
    const from = searchParams.get('from');
    const to = searchParams.get('to');

    const where: any = {};
    if (from || to) {
      where.journalDate = {};
      if (from) where.journalDate.gte = new Date(`${from}T00:00:00.000Z`);
      if (to) where.journalDate.lte = new Date(`${to}T23:59:59.999Z`);
    }

    const [accounts, journals] = await Promise.all([
      (db as any).glAccount.findMany({ where: { active: true }, orderBy: { code: 'asc' } }),
      (db as any).glJournal.findMany({
        where,
        include: {
          lines: {
            include: { account: true },
          },
        },
        orderBy: [{ journalDate: 'desc' }, { createdAt: 'desc' }],
        take: 100,
      }),
    ]);

    return safeJsonResponse({
      ok: true,
      data: {
        accounts: accounts.map((a: any) => ({
          ...a,
          isControlLedger: CONTROL_LEDGER_CODES.has(a.code),
        })),
        journals,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message || 'Failed to load vouchers' }, { status: 500 });
  }
}

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    assertCapability(user.role, 'REPORTS_PROFIT_COST');

    const body = await req.json();
    const {
      voucherType = 'JOURNAL', // RECEIPT | PAYMENT | CONTRA | JOURNAL
      journalDate,
      narration,
      pin,
      lines = [],
    } = body;

    if (!journalDate || !narration?.trim()) {
      return NextResponse.json({ ok: false, error: 'Date and narration are required' }, { status: 400 });
    }

    if (!Array.isArray(lines) || lines.length < 2) {
      return NextResponse.json({ ok: false, error: 'At least 2 balanced debit/credit lines are required' }, { status: 400 });
    }

    // M12 Rule: Manual journals / vouchers require Owner PIN
    const pinCheck = await PinGate.authorize({
      currentUser: user,
      requiredTier: 'OWNER',
      pin,
    });
    if (!pinCheck.authorized) {
      return NextResponse.json({ ok: false, error: pinCheck.error || 'Owner PIN required for manual voucher' }, { status: 403 });
    }

    // M12 Rule: Block direct manual entry into Stock, Girvi, or Party Control Ledgers
    for (const l of lines) {
      if (CONTROL_LEDGER_CODES.has(l.accountCode)) {
        return NextResponse.json(
          {
            ok: false,
            error: `Direct manual entry into control ledger (${l.accountCode}) is blocked. Use the Sales, Girvi, Purchase, or Udhari module instead.`,
          },
          { status: 400 }
        );
      }
    }

    const parsedLines = lines.map((l: any) => ({
      accountCode: String(l.accountCode),
      debitPaise: rupeesToPaise(Number(l.debitRupees) || 0),
      creditPaise: rupeesToPaise(Number(l.creditRupees) || 0),
    }));

    const jDate = new Date(`${journalDate.slice(0, 10)}T00:00:00.000Z`);

    const journal = await db.$transaction(async (tx) => {
      const created = await GlPostingService.postJournalEntry(tx, {
        journalDate: jDate,
        refType: `MANUAL_${voucherType}`,
        refId: await dayNumber(tx, 'VCH', 'manual_voucher'),
        narration: narration.trim(),
        createdById: user.id,
        lines: parsedLines,
      });

      await writeLog({
        module: 'ACCOUNTING',
        entityType: 'GlJournal',
        entityId: created.id,
        action: 'MANUAL_VOUCHER_POSTED',
        after: {
          journalNo: created.journalNo,
          voucherType,
          narration: narration.trim(),
          linesCount: parsedLines.length,
        },
        pinUsedBy: pinCheck.authorizedByUserId,
        userId: user.id,
        tx,
      });

      return created;
    });

    return safeJsonResponse({
      ok: true,
      message: `Voucher ${journal.journalNo} posted successfully`,
      data: journal,
    });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message || 'Failed to post voucher' }, { status: 400 });
  }
}

export const POST = guard('ACCOUNTS_WRITE', handlePOST, { once: true });
