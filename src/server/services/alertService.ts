// Implements: D12-ALT-01..14 | Doc: 12 §3
// Service layer for raising, deduplicating, snoozing, and resolving alerts.

import { db } from '@/server/db';
import { Prisma } from '@prisma/client';
import { getLiveDashboardRates } from '@/server/services/dailyRates';
import { girviAccounts } from '@/server/services/girviAccount';
import { parsePurityToPctAndPpt } from '@/domain/girvi/girviValuation';
import { paiseToRupees } from '@/domain/money';
import { judge } from '@/domain/inventory/tray';
import { tolerances } from '@/server/services/trays';
import { buildDedupeKey, isAlertVisibleToRole, isSnoozeActive } from '@/domain/alertRules';

export interface RaiseAlertParams {
  ruleCode: string;
  entityType: string;
  entityId: string;
  severity?: 'INFO' | 'WARN' | 'CRITICAL';
  payload?: unknown;
  rateSnapshotId?: string;
  tx?: Prisma.TransactionClient;
}

export async function raise(params: RaiseAlertParams) {
  const client = (params.tx ?? db) as typeof db;
  const dedupeKey = buildDedupeKey(params.ruleCode, params.entityType, params.entityId);

  // Find or create rule if not seeded
  let rule = await client.alertRule.findUnique({
    where: { code: params.ruleCode },
  });

  if (!rule) {
    rule = await client.alertRule.create({
      data: {
        code: params.ruleCode,
        module: 'SYSTEM',
        kind: 'EVENT',
        paramsJson: {},
        severity: params.severity ?? 'WARN',
        audienceJson: ['OWNER', 'MANAGER'],
        channelsJson: ['UI_BELL', 'UI_STRIP'],
      },
    });
  }

  const severity = params.severity ?? rule.severity;

  // Check for existing open/snoozed/ack instance with this dedupeKey
  const existing = await client.alertInstance.findFirst({
    where: {
      ruleId: rule.id,
      dedupeKey,
      status: { in: ['OPEN', 'ACK', 'SNOOZED'] },
    },
  });

  if (existing) {
    return client.alertInstance.update({
      where: { id: existing.id },
      data: {
        lastSeenAt: new Date(),
        occurrences: { increment: 1 },
        payloadJson: params.payload !== undefined ? (params.payload as Prisma.InputJsonValue) : (existing.payloadJson ?? Prisma.JsonNull),
        rateSnapshotId: params.rateSnapshotId ?? existing.rateSnapshotId,
      },
      include: { rule: true },
    });
  }

  return client.alertInstance.create({
    data: {
      ruleId: rule.id,
      entityType: params.entityType,
      entityId: params.entityId,
      dedupeKey,
      severity,
      occurrences: 1,
      status: 'OPEN',
      payloadJson: params.payload !== undefined ? (params.payload as Prisma.InputJsonValue) : Prisma.JsonNull,
      rateSnapshotId: params.rateSnapshotId ?? null,
    },
    include: { rule: true },
  });
}

export async function ack(instanceId: string, userId: string, tx?: Prisma.TransactionClient) {
  const client = (tx ?? db) as typeof db;
  return client.alertInstance.update({
    where: { id: instanceId },
    data: {
      status: 'ACK',
      ackById: userId,
      ackAt: new Date(),
    },
    include: { rule: true },
  });
}

export async function snooze(
  instanceId: string,
  userId: string,
  until: Date,
  tx?: Prisma.TransactionClient
) {
  const client = (tx ?? db) as typeof db;
  return client.alertInstance.update({
    where: { id: instanceId },
    data: {
      status: 'SNOOZED',
      snoozeUntil: until,
      ackById: userId,
      ackAt: new Date(),
    },
    include: { rule: true },
  });
}

export async function resolve(
  instanceId: string,
  note?: string,
  tx?: Prisma.TransactionClient
) {
  const client = (tx ?? db) as typeof db;
  return client.alertInstance.update({
    where: { id: instanceId },
    data: {
      status: 'RESOLVED',
      note: note ?? null,
    },
    include: { rule: true },
  });
}

export async function getOpenForUser(
  userRole: string,
  options: {
    status?: string;
    module?: string;
    severity?: string;
    limit?: number;
  } = {}
) {
  const where: Prisma.AlertInstanceWhereInput = {
    status: options.status ?? 'OPEN',
  };

  if (options.severity) {
    where.severity = options.severity;
  }
  if (options.module) {
    where.rule = { module: options.module };
  }

  const instances = await db.alertInstance.findMany({
    where,
    include: { rule: true },
    orderBy: { lastSeenAt: 'desc' },
    take: options.limit ?? 100,
  });

  // Filter instances by audience visibility for the user's role
  return instances.filter((inst) => {
    const audience = (inst.rule.audienceJson as string[]) || [];
    return isAlertVisibleToRole(audience, userRole);
  });
}

const DEFAULT_UNIFIED_RULES = [
  { code: 'GIRVI_DANGER_LEVERAGE', module: 'GIRVI', kind: 'THRESHOLD', severity: 'CRITICAL' },
  { code: 'GIRVI_OVERDUE', module: 'GIRVI', kind: 'SCHEDULE', severity: 'WARN' },
  { code: 'KHATA_OVERDUE', module: 'KHATA', kind: 'SCHEDULE', severity: 'WARN' },
  { code: 'REPLEDGE_VENDOR_DUE', module: 'REPLEDGE', kind: 'SCHEDULE', severity: 'WARN' },
  { code: 'MEMO_IN_OVERDUE', module: 'MEMO_IN', kind: 'SCHEDULE', severity: 'WARN' },
  { code: 'CUSTOM_ORDER_DUE', module: 'ORDERS', kind: 'SCHEDULE', severity: 'WARN' },
  { code: 'CASHBOOK_VARIANCE', module: 'CASHBOOK', kind: 'THRESHOLD', severity: 'CRITICAL' },
  { code: 'TRAY_VARIANCE', module: 'INVENTORY', kind: 'THRESHOLD', severity: 'WARN' },
  { code: 'STOCK_NEGATIVE', module: 'INVENTORY', kind: 'THRESHOLD', severity: 'CRITICAL' },
] as const;

async function ensureUnifiedAlertRules() {
  for (const r of DEFAULT_UNIFIED_RULES) {
    await db.alertRule.upsert({
      where: { code: r.code },
      update: { module: r.module, active: true },
      create: {
        code: r.code,
        module: r.module,
        kind: r.kind,
        paramsJson: {},
        severity: r.severity,
        audienceJson: ['OWNER', 'MANAGER', 'STAFF'],
        channelsJson: ['IN_APP'],
        active: true,
      },
    });
  }
}

async function autoClearAlert(ruleCode: string, entityId: string) {
  await db.alertInstance.updateMany({
    where: {
      entityId,
      status: { in: ['OPEN', 'ACK', 'SNOOZED'] },
      rule: { code: ruleCode },
    },
    data: { status: 'RESOLVED', note: 'Auto-resolved cleanly on sync' },
  });
}

/** Closes the alerts of one rule whose matter is no longer there. */
async function clearOthers(ruleCode: string, stillTrue: string[]) {
  await db.alertInstance.updateMany({
    where: { entityId: { notIn: stillTrue }, status: { in: ['OPEN', 'ACK', 'SNOOZED'] }, rule: { code: ruleCode } },
    data: { status: 'RESOLVED', note: 'Cleared: no longer true' },
  });
}

/**
 * Unified shop-wide evaluator across Girvi (incl. Danger Leverage >= 100% live market value),
 * Customer Khata, Vendor Girvi, Memo-In, Custom Orders, Cashbook, and Inventory.
 */
export async function evaluateThresholds(): Promise<{ evaluated: number; raised: number }> {
  await ensureUnifiedAlertRules();

  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const sevenDaysAhead = new Date(now.getTime() + 7 * 86400000);
  let evaluated = 0;
  let raisedCount = 0;

  // 1. Live Rates + Girvi Danger Leverage & Overdue Dues
  const rates = await getLiveDashboardRates();
  const activeGirvis = await db.girviLoan.findMany({
    where: { status: { in: ['ACTIVE', 'PARTIAL', 'OVERDUE'] } },
    include: {
      customer: { select: { id: true, name: true, phone: true } },
      items: { where: { isReleased: false } },
    },
    take: 300,
  });

  const accounts = await girviAccounts(activeGirvis, now);

  for (const g of activeGirvis) {
    evaluated++;
    const account = accounts.get(g.id)!;
    const accruedIntRupees = paiseToRupees(account.interestDuePaise);
    const totalOwedRupees = paiseToRupees(account.totalPayablePaise);
    const principalRupees = paiseToRupees(g.principalPaise);

    // Live Actual Pure Metal Value of unreleased ornaments in this Girvi
    let liveMetalValueRupees = 0;
    let totalNetGrams = 0;
    for (const item of g.items) {
      const netGrams = item.netWeightMg / 1000;
      totalNetGrams += netGrams;
      const parsed = parsePurityToPctAndPpt(item.purity, item.metal as any);
      const fineGrams = netGrams * (parsed.purityPct / 100);
      const rate24 = item.metal === 'SILVER' ? rates.silver999PerGram : rates.gold24PerGram;
      liveMetalValueRupees += fineGrams * rate24;
    }
    liveMetalValueRupees = Math.round(liveMetalValueRupees * 100) / 100;

    if (liveMetalValueRupees > 0) {
      const leveragePct = Math.round((totalOwedRupees / liveMetalValueRupees) * 1000) / 10;
      if (totalOwedRupees >= liveMetalValueRupees) {
        await raise({
          ruleCode: 'GIRVI_DANGER_LEVERAGE',
          entityType: 'GirviLoan',
          entityId: g.id,
          severity: 'CRITICAL',
          payload: {
            title: `DANGER LEVERAGE (${leveragePct}%): Girvi #${g.loanNo} exceeds live metal value`,
            loanNo: g.loanNo,
            customerName: g.customer.name,
            principalRupees,
            accruedIntRupees,
            totalOwedRupees,
            liveMetalValueRupees,
            netWeightGrams: Math.round(totalNetGrams * 1000) / 1000,
            leveragePct,
          },
        });
        raisedCount++;
      } else if (leveragePct >= 90) {
        await raise({
          ruleCode: 'GIRVI_DANGER_LEVERAGE',
          entityType: 'GirviLoan',
          entityId: g.id,
          severity: 'WARN',
          payload: {
            title: `High Leverage Warning (${leveragePct}%): Girvi #${g.loanNo} approaching metal value`,
            loanNo: g.loanNo,
            customerName: g.customer.name,
            principalRupees,
            accruedIntRupees,
            totalOwedRupees,
            liveMetalValueRupees,
            netWeightGrams: Math.round(totalNetGrams * 1000) / 1000,
            leveragePct,
          },
        });
        raisedCount++;
      } else if (leveragePct < 85) {
        await autoClearAlert('GIRVI_DANGER_LEVERAGE', g.id);
      }
    }

    if (g.dueDate && new Date(g.dueDate) < now) {
      const overdueDays = Math.floor((now.getTime() - new Date(g.dueDate).getTime()) / 86400000);
      await raise({
        ruleCode: 'GIRVI_OVERDUE',
        entityType: 'GirviLoan',
        entityId: g.id,
        severity: overdueDays > 30 ? 'CRITICAL' : 'WARN',
        payload: {
          title: `Girvi #${g.loanNo} due date passed (${overdueDays}d overdue)`,
          loanNo: g.loanNo,
          customerName: g.customer.name,
          dueDate: new Date(g.dueDate).toISOString().slice(0, 10),
          overdueDays,
          totalOwedRupees,
        },
      });
      raisedCount++;
    }
  }

  // 2. Customer Khata Overdue Dues
  const overdueKhatas = await db.customerCredit.findMany({
    where: {
      status: { in: ['OPEN', 'PARTIAL'] },
      promiseDate: { lt: now },
    },
    include: { customer: { select: { name: true } } },
    take: 200,
  });
  for (const k of overdueKhatas) {
    evaluated++;
    const overdueDays = Math.max(1, Math.floor((now.getTime() - new Date(k.promiseDate).getTime()) / 86400000));
    await raise({
      ruleCode: 'KHATA_OVERDUE',
      entityType: 'CustomerCredit',
      entityId: k.id,
      severity: overdueDays >= 30 ? 'CRITICAL' : 'WARN',
      payload: {
        title: `Khata #${k.creditNo} (${k.customer.name}) ${overdueDays}d past agreed due date`,
        creditNo: k.creditNo,
        customerName: k.customer.name,
        outstandingRupees: paiseToRupees(k.outstandingPrincipalPaise),
        promiseDate: new Date(k.promiseDate).toISOString().slice(0, 10),
        overdueDays,
      },
    });
    raisedCount++;
  }

  // 3. Vendor Girvi (Repledge) Due / Approaching Due
  const dueRepledges = await db.repledgeLoan.findMany({
    where: {
      status: 'ACTIVE',
      dueDate: { lte: sevenDaysAhead },
    },
    take: 100,
  });
  for (const r of dueRepledges) {
    evaluated++;
    const isPast = r.dueDate ? new Date(r.dueDate) < now : false;
    await raise({
      ruleCode: 'REPLEDGE_VENDOR_DUE',
      entityType: 'RepledgeLoan',
      entityId: r.id,
      severity: isPast ? 'CRITICAL' : 'WARN',
      payload: {
        title: `Vendor Girvi #${r.loanNo} (${r.vendorId}) ${isPast ? 'OVERDUE' : 'due within 7 days'}`,
        loanNo: r.loanNo,
        vendorId: r.vendorId,
        principalRupees: paiseToRupees(r.principalPaise),
        dueDate: r.dueDate ? new Date(r.dueDate).toISOString().slice(0, 10) : null,
      },
    });
    raisedCount++;
  }

  // 4. Memo-In Consignments still open past returnByDate (Grams)
  const openMemos = await db.memoIn.findMany({
    where: { status: 'OPEN', returnByDate: { lt: now } },
    include: { lines: { where: { status: { in: ['RECEIVED', 'ON_HOLD'] } } } },
    take: 100,
  });
  for (const m of openMemos) {
    evaluated++;
    const openNetGrams = Math.round((m.lines.reduce((s, l) => s + l.netMg, 0) / 1000) * 1000) / 1000;
    if (openNetGrams > 0) {
      const overdueDays = Math.max(1, Math.floor((now.getTime() - new Date(m.returnByDate).getTime()) / 86400000));
      await raise({
        ruleCode: 'MEMO_IN_OVERDUE',
        entityType: 'MemoIn',
        entityId: m.id,
        severity: overdueDays > 7 ? 'CRITICAL' : 'WARN',
        payload: {
          title: `Memo-In #${m.shopMemoNo} has ${openNetGrams.toFixed(3)} g still open (${overdueDays}d overdue)`,
          shopMemoNo: m.shopMemoNo,
          wholesaler: m.wholesalerVendorId,
          openNetGrams,
          openPieces: m.lines.length,
          returnByDate: new Date(m.returnByDate).toISOString().slice(0, 10),
        },
      });
      raisedCount++;
    } else {
      await autoClearAlert('MEMO_IN_OVERDUE', m.id);
    }
  }

  // 5. Custom Orders past promised delivery date
  const overdueOrders = await db.customOrder.findMany({
    where: {
      status: { notIn: ['DELIVERED', 'CANCELLED'] },
      customerPromiseDate: { lt: now },
    },
    include: { customer: { select: { name: true } } },
    take: 100,
  });
  for (const o of overdueOrders) {
    evaluated++;
    await raise({
      ruleCode: 'CUSTOM_ORDER_DUE',
      entityType: 'CustomOrder',
      entityId: o.id,
      severity: 'WARN',
      payload: {
        title: `Custom Order #${o.orderNo} (${o.customer.name}) past delivery promise date`,
        orderNo: o.orderNo,
        ornamentTitle: o.ornamentTitle,
        promiseDate: new Date(o.customerPromiseDate).toISOString().slice(0, 10),
        status: o.status,
      },
    });
    raisedCount++;
  }

  // 6. Cashbook & Metal Close Variances
  const shortDays = await db.businessDay.findMany({
    where: { state: 'CLOSED', date: { gte: new Date(now.getTime() - 7 * 86400000) }, NOT: [{ differencePaise: 0n }, { differencePaise: null }] },
  });
  for (const day of shortDays) {
    evaluated++;
    const date = day.date.toISOString().slice(0, 10);
    const difference = paiseToRupees(day.differencePaise!);
    await raise({
      ruleCode: 'CASHBOOK_VARIANCE',
      entityType: 'BusinessDay',
      entityId: day.id,
      severity: 'CRITICAL',
      payload: { title: `Cash on ${date} was ₹${Math.abs(difference).toLocaleString('en-IN')} ${difference < 0 ? 'short' : 'extra'}`, date, differenceRupees: difference },
    });
    raisedCount++;
  }
  await clearOthers('CASHBOOK_VARIANCE', shortDays.map((d) => d.id));

  // The latest weighing of each tray, until it matches or is approved
  const [counts, tray] = await Promise.all([
    db.trayCount.findMany({ orderBy: { createdAt: 'desc' }, distinct: ['trayId'], include: { tray: true } }),
    tolerances(),
  ]);
  const off = counts.filter((c) => c.status === 'COUNTED' && judge(c.scaleMg, c.expectedMg, tray[c.tray.metal as 'GOLD' | 'SILVER']).verdict !== 'MATCHES');
  for (const c of off) {
    evaluated++;
    const grams = (c.scaleMg - c.expectedMg) / 1000;
    await raise({
      ruleCode: 'TRAY_VARIANCE',
      entityType: 'TrayCount',
      entityId: c.id,
      severity: Math.abs(grams) >= 1 ? 'CRITICAL' : 'WARN',
      payload: { title: `${c.tray.name} weighed ${Math.abs(grams).toFixed(3)} g ${grams < 0 ? 'less' : 'more'} than it should`, varianceGrams: grams },
    });
    raisedCount++;
  }
  await clearOthers('TRAY_VARIANCE', off.map((c) => c.id));

  // 7. Negative stock items (STOCK_NEGATIVE)
  const negativeItems = await db.inventoryItem.findMany({
    where: {
      OR: [{ quantity: { lt: 0 } }, { grossWeightMg: { lt: 0 } }, { netWeightMg: { lt: 0 } }],
    },
    take: 50,
  });

  for (const item of negativeItems) {
    evaluated++;
    await raise({
      ruleCode: 'STOCK_NEGATIVE',
      entityType: 'InventoryItem',
      entityId: item.id,
      severity: 'CRITICAL',
      payload: {
        title: `Negative Stock on ${item.tagNo} (${item.category})`,
        tagNo: item.tagNo,
        quantity: item.quantity,
        netWeightGrams: Math.round((item.netWeightMg / 1000) * 1000) / 1000,
      },
    });
    raisedCount++;
  }

  // 8. Un-snooze expired snoozes
  const expiredSnoozes = await db.alertInstance.findMany({
    where: {
      status: 'SNOOZED',
      snoozeUntil: { lte: now },
    },
  });

  for (const inst of expiredSnoozes) {
    await db.alertInstance.update({
      where: { id: inst.id },
      data: { status: 'OPEN', snoozeUntil: null },
    });
  }

  return { evaluated: evaluated + expiredSnoozes.length, raised: raisedCount };
}
