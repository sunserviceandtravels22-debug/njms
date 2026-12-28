/**
 * ExceptionScanner — nightly SLA engine for NJMS (Blueprint §9, M24).
 *
 * Scans every module for open-ended states that are past their SLA deadline
 * and creates or refreshes ExceptionRecord rows.
 *
 * Called from: POST /api/cron/exception-scan (protected by CRON_SECRET header)
 * Suggested schedule: 23:00 IST daily via Vercel / server cron
 *
 * P0 exceptions BLOCK the day-close DayCloseSession lock.
 * P1 exceptions surface as dashboard alerts only.
 */

import { db } from '@/server/db';
import { getLiveDashboardRates } from '@/server/services/dailyRates';
import { calculateGirviInterest, calculateMultiTrancheGirviInterest } from '@/domain/interest/girviInterest';
import { parsePurityToPctAndPpt } from '@/domain/girvi/girviValuation';
import { paiseToRupees } from '@/domain/money';

// ─── SLA helpers ──────────────────────────────────────────────────────────────

/** Read an integer SLA setting from the Settings table (falls back to default). */
async function getSlaValue(key: string, defaultDays: number): Promise<number> {
  try {
    const setting = await db.setting.findFirst({ where: { key } });
    if (setting?.value) return Number(setting.value);
  } catch {
    // silently use default
  }
  return defaultDays;
}

function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

function addHours(date: Date, hours: number): Date {
  return new Date(date.getTime() + hours * 60 * 60 * 1000);
}

/** Create or skip (idempotent) an ExceptionRecord for an entity. */
async function raiseException({
  shopId = 'main',
  exceptionType,
  severity,
  entityType,
  entityId,
  slaDeadline,
  nextAction,
}: {
  shopId?: string;
  exceptionType: string;
  severity: 'P0' | 'P1';
  entityType: string;
  entityId: string;
  slaDeadline: Date;
  nextAction?: string;
}): Promise<void> {
  // Check if already open — avoid duplicates
  const existing = await (db as any).exceptionRecord.findFirst({
    where: {
      entityType,
      entityId,
      exceptionType,
      status: { in: ['OPEN', 'EXTENDED'] },
    },
  });

  if (existing) {
    // Refresh SLA deadline if it has shifted
    if (existing.slaDeadline.getTime() !== slaDeadline.getTime()) {
      await (db as any).exceptionRecord.update({
        where: { id: existing.id },
        data: { slaDeadline, updatedAt: new Date() },
      });
    }
    return; // already tracked
  }

  await (db as any).exceptionRecord.create({
    data: {
      shopId,
      exceptionType,
      severity,
      entityType,
      entityId,
      slaDeadline,
      nextAction,
      status: 'OPEN',
    },
  });
}

// ─── Scanners ─────────────────────────────────────────────────────────────────

/** Gap 1 / Sprint 10: Old gold items sitting at refinery past SLA. */
async function scanRefineryOverdue(slaDays: number): Promise<number> {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - slaDays);

  const items = await db.oldGoldItem.findMany({
    where: {
      status: 'SENT_TO_REFINERY',
      voucher: {
        createdAt: { lt: cutoff },
      },
    },
    select: {
      id: true,
      voucher: { select: { createdAt: true } },
    },
  });

  for (const item of items) {
    await raiseException({
      exceptionType: 'REFINERY_OVERDUE',
      severity: 'P1',
      entityType: 'OldGoldItem',
      entityId: item.id,
      slaDeadline: addDays(item.voucher.createdAt, slaDays),
      nextAction: 'Contact refinery for status update or initiate insurance claim',
    });
  }
  return items.length;
}

/** Gap 4 / Sprint 13: Jangad vouchers overdue with no resolution. */
async function scanJangadDefault(): Promise<number> {
  const overdueVouchers = await (db as any).jangadVoucher.findMany({
    where: {
      status: 'OVERDUE',
    },
    select: { id: true, dueDate: true, vendorId: true },
  });

  for (const v of overdueVouchers) {
    await raiseException({
      exceptionType: 'JANGAD_DEFAULT',
      severity: 'P0',
      entityType: 'JangadVoucher',
      entityId: v.id,
      slaDeadline: v.dueDate ?? new Date(), // already past due
      nextAction: 'Issue formal notice, check FIR requirements, contact financier',
    });
  }
  return overdueVouchers.length;
}

/** Gap 5 / Sprint 14: Karigar job cards past target completion date. */
async function scanKarigarOverdue(slaDays: number): Promise<number> {
  const cutoff = new Date();
  const overdue = await (db as any).karigarJobCard.findMany({
    where: {
      status: { in: ['ISSUED', 'IN_FABRICATION'] },
      targetCompletionDate: { lt: cutoff },
    },
    select: { id: true, targetCompletionDate: true },
  });

  for (const jc of overdue) {
    await raiseException({
      exceptionType: 'KARIGAR_OVERDUE',
      severity: 'P1',
      entityType: 'KarigarJobCard',
      entityId: jc.id,
      slaDeadline: addDays(jc.targetCompletionDate, slaDays),
      nextAction: 'Follow up with karigar; escalate to manager if no update within 48h',
    });
  }
  return overdue.length;
}

/** Gap 7 / Sprint 15: Re-pledge recall requests past SLA. */
async function scanRepledgeRecallBreach(slaHours: number): Promise<number> {
  const cutoff = addHours(new Date(), -slaHours);

  const links = await (db as any).repledgeLink.findMany({
    where: {
      recallStatus: 'REQUESTED',
      recallRequestedAt: { lt: cutoff },
    },
    select: { id: true, recallRequestedAt: true },
  });

  for (const link of links) {
    await raiseException({
      exceptionType: 'REPLEDGE_RECALL_BREACH',
      severity: 'P0',
      entityType: 'RepledgeLink',
      entityId: link.id,
      slaDeadline: addHours(link.recallRequestedAt, slaHours),
      nextAction: 'Contact financer immediately; offer substitution or escalate to owner',
    });
  }
  return links.length;
}

/** Gap 2 / Sprint 11: Custom orders cancelled without a cancellation voucher. */
async function scanOrderCancelUnsettled(): Promise<number> {
  const orders = await (db as any).customOrder.findMany({
    where: { status: 'CANCELLED' },
    select: { id: true, updatedAt: true },
  });

  // Filter those without a cancellation voucher
  let count = 0;
  for (const order of orders) {
    const voucher = await (db as any).orderCancellationVoucher.findFirst({
      where: { customOrderId: order.id },
    });
    if (!voucher) {
      await raiseException({
        exceptionType: 'ORDER_CANCEL_UNSETTLED',
        severity: 'P0',
        entityType: 'CustomOrder',
        entityId: order.id,
        slaDeadline: addDays(order.updatedAt, 3),
        nextAction: 'Create cancellation voucher: refund, credit transfer, or forfeit',
      });
      count++;
    }
  }
  return count;
}

/** Gap 6 / Sprint 13: Repair tickets unclaimed past 30 days. */
async function scanUnclaimedRepairTickets(): Promise<number> {
  const cutoff30 = addDays(new Date(), -30);
  const cutoff60 = addDays(new Date(), -60);
  const cutoff90 = addDays(new Date(), -90);

  const tickets = await (db as any).karigarJobCard.findMany({
    where: {
      status: 'COMPLETED',
      updatedAt: { lt: cutoff30 },
    },
    select: { id: true, updatedAt: true },
  });

  for (const ticket of tickets) {
    const ageDays = Math.floor(
      (Date.now() - ticket.updatedAt.getTime()) / (1000 * 86400),
    );

    const severity = ageDays >= 90 ? 'P0' : 'P1';
    const slaDeadline =
      ageDays >= 90
        ? addDays(ticket.updatedAt, 90)
        : ageDays >= 60
        ? addDays(ticket.updatedAt, 60)
        : addDays(ticket.updatedAt, 30);

    await raiseException({
      exceptionType: 'UNCLAIMED_TICKET',
      severity,
      entityType: 'KarigarJobCard',
      entityId: ticket.id,
      slaDeadline,
      nextAction:
        ageDays >= 90
          ? 'Owner approval required for salvage of unclaimed item'
          : 'Send reminder notice to customer',
    });
  }
  return tickets.length;
}

// ─── Main entry point ─────────────────────────────────────────────────────────

/** Girvi Principal + Interest >= Live Metal Value (Danger Leverage) */
async function scanGirviDangerAndOverdue(): Promise<{ danger: number; overdue: number }> {
  const now = new Date();
  const rates = await getLiveDashboardRates();
  const activeGirvis = await db.girviLoan.findMany({
    where: { status: { in: ['ACTIVE', 'PARTIAL', 'OVERDUE'] } },
    include: {
      customer: { select: { name: true } },
      items: { where: { isReleased: false } },
    },
    take: 300,
  });

  const girviIds = activeGirvis.map((g) => g.id);
  const openTranches = girviIds.length > 0
    ? await db.girviTranche.findMany({
        where: { girviId: { in: girviIds }, status: 'OPEN' },
        orderBy: { seqNo: 'asc' },
      })
    : [];
  const tranchesByGirvi = new Map<string, typeof openTranches>();
  for (const t of openTranches) {
    const arr = tranchesByGirvi.get(t.girviId) || [];
    arr.push(t);
    tranchesByGirvi.set(t.girviId, arr);
  }

  let danger = 0;
  let overdue = 0;

  for (const g of activeGirvis) {
    const gTranches = tranchesByGirvi.get(g.id) || [];
    let totalOwedRupees = 0;
    if (gTranches.length > 0) {
      const mRes = calculateMultiTrancheGirviInterest({
        tranches: gTranches.map((t) => ({
          id: t.id,
          seqNo: t.seqNo,
          kind: t.kind,
          startDate: t.startDate,
          principalOpenPaise: t.principalOpenPaise,
          ratePerMonthPct: Number(t.ratePerMonthPct),
          interestMode: (t.compounding as any) || (g.interestMode as any) || 'COMPOUND_YEARLY',
        })),
        asOfDate: now,
        partialMonthRule: (g.partialMonthRule as any) || 'PRORATA_DAYS',
        minMonths: g.minMonths,
        gracePeriodDays: g.gracePeriodDays,
      });
      totalOwedRupees = paiseToRupees(mRes.totalPayablePaise);
    } else {
      const iRes = calculateGirviInterest({
        principalPaise: g.principalPaise,
        ratePerMonthPct: Number(g.interestRatePerMonthPct),
        pledgeDate: g.date,
        asOfDate: now,
        interestMode: (g.interestMode as any) || 'COMPOUND_YEARLY',
        partialMonthRule: (g.partialMonthRule as any) || 'PRORATA_DAYS',
        minMonths: g.minMonths,
        gracePeriodDays: g.gracePeriodDays,
      });
      totalOwedRupees = paiseToRupees(iRes.suggestedTotalPayablePaise);
    }

    let liveMetalValueRupees = 0;
    for (const item of g.items) {
      const parsed = parsePurityToPctAndPpt(item.purity, item.metal as any);
      const fineGrams = (item.netWeightMg / 1000) * (parsed.purityPct / 100);
      liveMetalValueRupees += fineGrams * (item.metal === 'SILVER' ? rates.silver999PerGram : rates.gold24PerGram);
    }

    if (liveMetalValueRupees > 0) {
      const leveragePct = Math.round((totalOwedRupees / liveMetalValueRupees) * 1000) / 10;
      if (leveragePct >= 90) {
        danger++;
        await raiseException({
          exceptionType: 'GIRVI_DANGER_LEVERAGE',
          severity: leveragePct >= 100 ? 'P0' : 'P1',
          entityType: 'GirviLoan',
          entityId: g.id,
          slaDeadline: now,
          nextAction: `Girvi #${g.loanNo} (${g.customer.name}): Total Owed ₹${Math.round(totalOwedRupees).toLocaleString('en-IN')} vs Live Value ₹${Math.round(liveMetalValueRupees).toLocaleString('en-IN')} (${leveragePct}%). Contact borrower or issue recovery notice.`,
        });
      }
    }

    if (g.dueDate && new Date(g.dueDate) < now) {
      overdue++;
      const daysOver = Math.max(1, Math.floor((now.getTime() - new Date(g.dueDate).getTime()) / 86400000));
      await raiseException({
        exceptionType: 'GIRVI_OVERDUE',
        severity: daysOver > 30 ? 'P0' : 'P1',
        entityType: 'GirviLoan',
        entityId: g.id,
        slaDeadline: g.dueDate,
        nextAction: `Girvi #${g.loanNo} (${g.customer.name}) is ${daysOver}d overdue (Due ₹${Math.round(totalOwedRupees).toLocaleString('en-IN')}).`,
      });
    }
  }

  return { danger, overdue };
}

/** Khata & Memo-In Overdue Exceptions */
async function scanKhataAndMemoOverdue(): Promise<{ khataOverdue: number; memoInOverdue: number }> {
  const now = new Date();
  const [overdueKhatas, openMemos] = await Promise.all([
    db.customerCredit.findMany({
      where: { status: { in: ['OPEN', 'PARTIAL'] }, promiseDate: { lt: now } },
      include: { customer: { select: { name: true } } },
      take: 150,
    }),
    db.memoIn.findMany({
      where: { status: 'OPEN', returnByDate: { lt: now } },
      include: { lines: { where: { status: { in: ['RECEIVED', 'ON_HOLD'] } } } },
      take: 100,
    }),
  ]);

  let khataOverdue = 0;
  for (const k of overdueKhatas) {
    khataOverdue++;
    await raiseException({
      exceptionType: 'KHATA_OVERDUE',
      severity: 'P1',
      entityType: 'CustomerCredit',
      entityId: k.id,
      slaDeadline: k.promiseDate,
      nextAction: `Follow up Khata #${k.creditNo} (${k.customer.name}) — Outstanding ₹${paiseToRupees(k.outstandingPrincipalPaise).toLocaleString('en-IN')}`,
    });
  }

  let memoInOverdue = 0;
  for (const m of openMemos) {
    const openGrams = Math.round((m.lines.reduce((s, l) => s + l.netMg, 0) / 1000) * 1000) / 1000;
    if (openGrams <= 0) continue;
    memoInOverdue++;
    await raiseException({
      exceptionType: 'MEMO_IN_OVERDUE',
      severity: 'P1',
      entityType: 'MemoIn',
      entityId: m.id,
      slaDeadline: m.returnByDate,
      nextAction: `Return or convert remaining ${openGrams.toFixed(3)} g (${m.lines.length} pcs) from Wholesaler Memo #${m.shopMemoNo}.`,
    });
  }

  return { khataOverdue, memoInOverdue };
}

export interface ScanResult {
  refineryOverdue: number;
  jangadDefault: number;
  karigarOverdue: number;
  repledgeRecallBreach: number;
  orderCancelUnsettled: number;
  unclaimedTickets: number;
  girviDangerLeverage: number;
  girviOverdue: number;
  khataOverdue: number;
  memoInOverdue: number;
  scannedAt: Date;
}

/**
 * Run all exception scanners. Called by the cron route.
 * Each scanner is idempotent — safe to run multiple times per day.
 */
export async function runExceptionScan(shopId = 'main'): Promise<ScanResult> {
  const [slaDaysRefinery, slaDaysKarigar, slaHoursRepledge] = await Promise.all([
    getSlaValue('sla_refinery_lot_days', 15),
    getSlaValue('sla_karigar_jobcard_days', 60),
    getSlaValue('sla_repledge_recall_hours', 48),
  ]);

  const [
    refineryOverdue,
    jangadDefault,
    karigarOverdue,
    repledgeRecallBreach,
    orderCancelUnsettled,
    unclaimedTickets,
    girviRes,
    khataMemoRes,
  ] = await Promise.all([
    scanRefineryOverdue(slaDaysRefinery),
    scanJangadDefault(),
    scanKarigarOverdue(slaDaysKarigar),
    scanRepledgeRecallBreach(slaHoursRepledge),
    scanOrderCancelUnsettled(),
    scanUnclaimedRepairTickets(),
    scanGirviDangerAndOverdue(),
    scanKhataAndMemoOverdue(),
  ]);

  return {
    refineryOverdue,
    jangadDefault,
    karigarOverdue,
    repledgeRecallBreach,
    orderCancelUnsettled,
    unclaimedTickets,
    girviDangerLeverage: girviRes.danger,
    girviOverdue: girviRes.overdue,
    khataOverdue: khataMemoRes.khataOverdue,
    memoInOverdue: khataMemoRes.memoInOverdue,
    scannedAt: new Date(),
  };
}

/**
 * Check if there are any P0 exceptions blocking the day close for today.
 * Returns the blocking exceptions (empty array = clear to close).
 */
export async function getP0BlockersForDayClose(shopId = 'main'): Promise<unknown[]> {
  return (db as any).exceptionRecord.findMany({
    where: {
      shopId,
      severity: 'P0',
      status: 'OPEN',
      slaDeadline: { lt: new Date() },
    },
    orderBy: { slaDeadline: 'asc' },
  });
}
