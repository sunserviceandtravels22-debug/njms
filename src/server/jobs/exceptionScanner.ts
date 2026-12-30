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
import { girviAccounts } from '@/server/services/girviAccount';
import { heldValuePaise } from '@/server/services/girviPosition';
import { todayInIndia } from '@/domain/dates';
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

/** What this run found, so rows whose cause has gone can be closed. */
let found = new Set<string>();
const rowKey = (type: string, id: string) => `${type}|${id}`;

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
  found.add(rowKey(exceptionType, entityId));
  // Closed by hand for this same matter: it stays closed until the date moves
  const byHand = await (db as any).exceptionRecord.findFirst({
    where: { entityType, entityId, exceptionType, closedEntityTerminalState: 'CLOSED_BY_HAND', slaDeadline },
  });
  if (byHand) return;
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
      status: { in: ['OPEN', 'PARTIALLY_SETTLED', 'OVERDUE'] },
      returnDeadline: { lt: new Date(todayInIndia()) },
    },
    select: { id: true, returnDeadline: true },
  });

  for (const v of overdueVouchers) {
    await raiseException({
      exceptionType: 'JANGAD_DEFAULT',
      severity: 'P0',
      entityType: 'JangadVoucher',
      entityId: v.id,
      slaDeadline: v.returnDeadline,
      nextAction: 'Goods on approval are past their return date: call the customer',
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
      returnedOn: null,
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
      where: { orderId: order.id },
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

// ─── Main entry point ─────────────────────────────────────────────────────────

/** Girvi Principal + Interest >= Live Metal Value (Danger Leverage) */
async function scanGirviDangerAndOverdue(): Promise<{ danger: number; overdue: number }> {
  const now = new Date();
  const rates = await getLiveDashboardRates();
  const today = new Date(todayInIndia());
  const activeGirvis = await db.girviLoan.findMany({
    where: { status: { in: ['ACTIVE', 'PARTIAL', 'OVERDUE'] } },
    include: {
      customer: { select: { name: true } },
      items: { where: { isReleased: false } },
    },
  });

  const accounts = await girviAccounts(activeGirvis, now);

  let danger = 0;
  let overdue = 0;

  for (const g of activeGirvis) {
    const totalOwedRupees = paiseToRupees(accounts.get(g.id)!.totalPayablePaise);

    const liveMetalValueRupees = Number(heldValuePaise(g.items, rates)) / 100;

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

    if (g.dueDate && new Date(g.dueDate) < today) {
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
    }),
    db.memoIn.findMany({
      where: { status: 'OPEN', returnByDate: { lt: now } },
      include: { lines: { where: { status: { in: ['RECEIVED', 'ON_HOLD'] } } } },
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

const SCANNED_TYPES = [
  'REFINERY_OVERDUE',
  'JANGAD_DEFAULT',
  'KARIGAR_OVERDUE',
  'REPLEDGE_RECALL_BREACH',
  'ORDER_CANCEL_UNSETTLED',
  'GIRVI_DANGER_LEVERAGE',
  'GIRVI_OVERDUE',
  'KHATA_OVERDUE',
  'MEMO_IN_OVERDUE',
];

export interface ScanResult {
  refineryOverdue: number;
  jangadDefault: number;
  karigarOverdue: number;
  repledgeRecallBreach: number;
  orderCancelUnsettled: number;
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
  found = new Set();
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
    girviRes,
    khataMemoRes,
  ] = await Promise.all([
    scanRefineryOverdue(slaDaysRefinery),
    scanJangadDefault(),
    scanKarigarOverdue(slaDaysKarigar),
    scanRepledgeRecallBreach(slaHoursRepledge),
    scanOrderCancelUnsettled(),
    scanGirviDangerAndOverdue(),
    scanKhataAndMemoOverdue(),
  ]);

  // Whatever this run no longer finds has been dealt with
  const open = await db.exceptionRecord.findMany({
    where: { status: { in: ['OPEN', 'EXTENDED'] }, exceptionType: { in: SCANNED_TYPES } },
    select: { id: true, exceptionType: true, entityId: true },
  });
  const gone = open.filter((r) => !found.has(rowKey(r.exceptionType, r.entityId))).map((r) => r.id);
  if (gone.length) {
    await db.exceptionRecord.updateMany({ where: { id: { in: gone } }, data: { status: 'CLOSED', closedAt: new Date(), closedEntityTerminalState: 'RESOLVED' } });
  }

  return {
    refineryOverdue,
    jangadDefault,
    karigarOverdue,
    repledgeRecallBreach,
    orderCancelUnsettled,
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
