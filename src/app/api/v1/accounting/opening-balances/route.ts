import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { assertCapability } from '@/server/permissions';
import { db } from '@/server/db';
import { rupeesToPaise } from '@/domain/money';
import { computeOpeningBalanceSummary, OpeningBalancesInput } from '@/domain/accounting/openingBalance';
import { GlPostingService } from '@/server/services/glPosting';
import { PinGate } from '@/server/auth/pinGate';
import { writeLog } from '@/server/services/activityLog';
import { safeJsonResponse } from '@/lib/json';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

const OPENING_SETTING_KEY = 'accounting.openingBalances';

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const [setting, girviAgg, creditAgg, repledgeAgg, stockItems] = await Promise.all([
      db.setting.findUnique({ where: { key: OPENING_SETTING_KEY } }),
      db.girviLoan.aggregate({
        where: { status: { in: ['ACTIVE', 'PARTIAL', 'OVERDUE'] } },
        _sum: { principalPaise: true },
        _count: { _all: true },
      }),
      db.customerCredit.aggregate({
        where: { status: { in: ['OPEN', 'PARTIAL', 'OVERDUE'] } },
        _sum: { principalPaise: true, paidPrincipalPaise: true },
        _count: { _all: true },
      }),
      db.repledgeLoan.aggregate({
        where: { status: 'ACTIVE' },
        _sum: { principalPaise: true },
        _count: { _all: true },
      }),
      db.inventoryItem.findMany({
        where: { status: 'IN_STOCK', ownership: 'OWNED' },
        select: { metal: true, netWeightMg: true, purityPpt: true },
      }),
    ]);

    return safeJsonResponse({
      ok: true,
      data: {
        saved: setting?.value ?? null,
        liveModulesSummary: {
          activeGirviCount: girviAgg._count._all,
          activeGirviPrincipalRupees: Number(girviAgg._sum.principalPaise ?? 0n) / 100,
          openUdhariCount: creditAgg._count._all,
          openUdhariPrincipalRupees:
            Number((creditAgg._sum.principalPaise ?? 0n) - (creditAgg._sum.paidPrincipalPaise ?? 0n)) / 100,
          activeVendorLoansCount: repledgeAgg._count._all,
          activeVendorLoansRupees: Number(repledgeAgg._sum.principalPaise ?? 0n) / 100,
          ownedStockCount: stockItems.length,
        },
      },
    });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message || 'Failed to load opening balances' }, { status: 500 });
  }
}

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    assertCapability(user.role, 'EDIT_RATES_SETTINGS');

    const body = await req.json();
    const {
      openingDate,
      lock = false,
      pin,
      reason,
      cashRupees = 0,
      bankRupees = 0,
      stockEntries = [],
      udhariReceivableRupees = 0,
      girviPrincipalRupees = 0,
      girviInterestDueRupees = 0,
      financierLoanRupees = 0,
      financierInterestDueRupees = 0,
      supplierCashDueRupees = 0,
      supplierMetalFineGrams = 0,
      supplierMetalRatePerGramRupees = 0,
    } = body;

    if (!openingDate) {
      return NextResponse.json({ ok: false, error: 'Opening date is required' }, { status: 400 });
    }

    const existing = await db.setting.findUnique({ where: { key: OPENING_SETTING_KEY } });
    const prevVal = (existing?.value as any) ?? null;

    if (prevVal?.locked || lock) {
      const pinCheck = await PinGate.authorize({
        currentUser: user,
        requiredTier: 'OWNER',
        pin,
      });
      if (!pinCheck.authorized) {
        return NextResponse.json({ ok: false, error: pinCheck.error || 'Owner PIN required' }, { status: 403 });
      }
      if (prevVal?.locked && !reason?.trim()) {
        return NextResponse.json(
          { ok: false, error: 'Reason is mandatory to adjust already-locked opening balances' },
          { status: 400 }
        );
      }
    }

    const calcInput: OpeningBalancesInput = {
      cashRupees: Number(cashRupees) || 0,
      bankRupees: Number(bankRupees) || 0,
      stockEntries: Array.isArray(stockEntries) ? stockEntries : [],
      udhariReceivableRupees: Number(udhariReceivableRupees) || 0,
      girviPrincipalRupees: Number(girviPrincipalRupees) || 0,
      girviInterestDueRupees: Number(girviInterestDueRupees) || 0,
      financierLoanRupees: Number(financierLoanRupees) || 0,
      financierInterestDueRupees: Number(financierInterestDueRupees) || 0,
      supplierCashDueRupees: Number(supplierCashDueRupees) || 0,
      supplierMetalFineGrams: Number(supplierMetalFineGrams) || 0,
      supplierMetalRatePerGramRupees: Number(supplierMetalRatePerGramRupees) || 0,
    };

    const summary = computeOpeningBalanceSummary(calcInput);
    if (!summary.isBalanced) {
      return NextResponse.json({ ok: false, error: 'Opening trial balance does not balance' }, { status: 400 });
    }

    const opDateObj = new Date(`${openingDate.slice(0, 10)}T00:00:00.000Z`);

    const savedPayload = {
      openingDate: openingDate.slice(0, 10),
      ...calcInput,
      summary,
      locked: Boolean(lock || prevVal?.locked),
      lockedAt: lock ? new Date().toISOString() : prevVal?.lockedAt ?? null,
      lockedById: lock ? user.id : prevVal?.lockedById ?? null,
      updatedAt: new Date().toISOString(),
    };

    const result = await db.$transaction(async (tx) => {
      await tx.setting.upsert({
        where: { key: OPENING_SETTING_KEY },
        update: { value: savedPayload as any, updatedById: user.id },
        create: { key: OPENING_SETTING_KEY, value: savedPayload as any, updatedById: user.id },
      });

      // Only post opening GL journal + FundAccount opening + Metal opening when Owner locks Day-One Opening
      if (lock) {
        const cashDrawer = await tx.fundAccount.findFirst({ where: { type: 'CASH', active: true } });
        if (cashDrawer) {
          await tx.fundAccount.update({
            where: { id: cashDrawer.id },
            data: { openingPaise: rupeesToPaise(calcInput.cashRupees), openingDate: opDateObj },
          });
        }
        const bankAcc = await tx.fundAccount.findFirst({ where: { type: 'BANK', active: true } });
        if (bankAcc) {
          await tx.fundAccount.update({
            where: { id: bankAcc.id },
            data: { openingPaise: rupeesToPaise(calcInput.bankRupees), openingDate: opDateObj },
          });
        }

        // The cashbook starts from these amounts. Earlier opening rows are cancelled by opposite rows.
        const earlier = await tx.payment.findMany({ where: { refType: 'OPENING' } });
        const cancelled = new Set(earlier.map((p) => p.reversedOfId).filter(Boolean));
        for (const p of earlier.filter((p) => !p.reversedOfId && !cancelled.has(p.id))) {
          await tx.payment.create({
            data: {
              businessDate: p.businessDate,
              refType: 'OPENING',
              refId: p.refId,
              direction: p.direction === 'IN' ? 'OUT' : 'IN',
              flowKind: 'OPENING_BALANCE',
              mode: p.mode,
              amountPaise: p.amountPaise,
              reversedOfId: p.id,
              createdById: user.id,
            },
          });
        }
        for (const [mode, rupees] of [['CASH', calcInput.cashRupees], ['BANK', calcInput.bankRupees]] as const) {
          if (rupees <= 0) continue;
          await tx.payment.create({
            data: {
              businessDate: opDateObj,
              refType: 'OPENING',
              refId: `OPEN-${openingDate.slice(0, 10)}`,
              direction: 'IN',
              flowKind: 'OPENING_BALANCE',
              mode,
              amountPaise: rupeesToPaise(rupees),
              createdById: user.id,
            },
          });
        }

        // Reverse any prior OPENING GL journal before posting updated opening journal
        const priorOpenings = await (tx as any).glJournal.findMany({
          where: { refType: 'OPENING', status: 'POSTED' },
        });
        for (const pj of priorOpenings) {
          await (tx as any).glJournal.update({
            where: { id: pj.id },
            data: { status: 'REVERSED' },
          });
        }

        const lines: Array<{ accountCode: string; debitPaise: bigint; creditPaise: bigint }> = [];
        if (calcInput.cashRupees > 0) lines.push({ accountCode: '1001', debitPaise: rupeesToPaise(calcInput.cashRupees), creditPaise: 0n });
        if (calcInput.bankRupees > 0) lines.push({ accountCode: '1002', debitPaise: rupeesToPaise(calcInput.bankRupees), creditPaise: 0n });
        if (summary.stockTotalRupees > 0) lines.push({ accountCode: '1003', debitPaise: rupeesToPaise(summary.stockTotalRupees), creditPaise: 0n });
        if (calcInput.udhariReceivableRupees > 0) lines.push({ accountCode: '1005', debitPaise: rupeesToPaise(calcInput.udhariReceivableRupees), creditPaise: 0n });
        if (calcInput.girviPrincipalRupees > 0) lines.push({ accountCode: '1006', debitPaise: rupeesToPaise(calcInput.girviPrincipalRupees), creditPaise: 0n });
        if (calcInput.girviInterestDueRupees > 0) lines.push({ accountCode: '1007', debitPaise: rupeesToPaise(calcInput.girviInterestDueRupees), creditPaise: 0n });

        if (calcInput.financierLoanRupees > 0) lines.push({ accountCode: '2005', debitPaise: 0n, creditPaise: rupeesToPaise(calcInput.financierLoanRupees) });
        if (calcInput.financierInterestDueRupees > 0) lines.push({ accountCode: '2006', debitPaise: 0n, creditPaise: rupeesToPaise(calcInput.financierInterestDueRupees) });
        if (summary.supplierTotalRupees > 0) lines.push({ accountCode: '2001', debitPaise: 0n, creditPaise: rupeesToPaise(summary.supplierTotalRupees) });

        if (summary.ownersCapitalBalancingRupees >= 0) {
          lines.push({
            accountCode: '2501',
            debitPaise: 0n,
            creditPaise: rupeesToPaise(summary.ownersCapitalBalancingRupees),
          });
        } else {
          lines.push({
            accountCode: '2501',
            debitPaise: rupeesToPaise(Math.abs(summary.ownersCapitalBalancingRupees)),
            creditPaise: 0n,
          });
        }

        if (lines.length > 0) {
          await GlPostingService.postJournalEntry(tx, {
            journalDate: opDateObj,
            refType: 'OPENING',
            refId: `OPEN-${openingDate.slice(0, 10)}`,
            narration: `M1 Day-One Opening Balances (${openingDate.slice(0, 10)})${reason ? ` — ${reason}` : ''}`,
            createdById: user.id,
            lines,
            allowLockedPeriodOverride: true,
          });
        }
      }

      await writeLog({
        module: 'ACCOUNTING',
        entityType: 'OPENING_BALANCES',
        entityId: openingDate.slice(0, 10),
        action: lock ? 'OPENING_LOCKED' : 'OPENING_DRAFT_SAVED',
        before: prevVal,
        after: savedPayload,
        reasonText: reason || undefined,
        userId: user.id,
        tx,
      });

      return savedPayload;
    });

    return safeJsonResponse({
      ok: true,
      message: lock ? 'Opening balances locked & posted to Trial Balance' : 'Opening balances draft saved',
      data: result,
    });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message || 'Failed to save opening balances' }, { status: 500 });
  }
}

export const POST = guard('EDIT_RATES_SETTINGS', handlePOST);
