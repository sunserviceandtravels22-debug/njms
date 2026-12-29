// Implements: FR-CSH-01, FR-CSH-03 | Screen: S-50 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §9
// Hand-entered cash and bank lines: recording, moving between drawer and bank, reversing,
// settling UPI and card receipts, and cheques. Call inside one transaction.
import { Direction, FlowKind, PayMode, PayRefType, Prisma, type Payment } from '@prisma/client';
import { purposeByKey, purposeFrom, type Purpose } from '@/domain/cash/purposes';
import { BANK, DRAWER, potBalances, type MoneyRow } from '@/domain/cash/balances';
import { todayInIndia } from '@/domain/dates';
import { CASH_REF, postEntry, reverseEntries } from '@/server/services/accounting';
import { writeLog } from '@/server/services/activityLog';

type Tx = Prisma.TransactionClient;

export class CashError extends Error {
  constructor(message: string, readonly status = 400, readonly confirm = false) {
    super(message);
  }
}

export const ENTRY_MODES = ['CASH', 'UPI', 'CARD', 'BANK', 'CHEQUE'] as const;
const rs = (p: bigint) => `₹${(Number(p) / 100).toLocaleString('en-IN')}`;
const day = (d: Date) => d.toISOString().slice(0, 10);

/** The books account for the money side. UPI and card in are on their way; out, they leave the bank. */
export const moneyCode = (mode: string, direction: 'IN' | 'OUT') =>
  mode === 'CASH' ? '1001' : (mode === 'UPI' || mode === 'CARD') && direction === 'IN' ? '1009' : '1002';

const toRow = (p: Payment): MoneyRow => ({
  id: p.id,
  date: day(p.businessDate),
  direction: p.direction,
  mode: p.mode,
  amountPaise: p.amountPaise,
  reversedOfId: p.reversedOfId,
  settled: p.utrChecked,
  chargePaise: p.chargePaise,
  fundAccountId: p.fundAccountId,
});

export async function moneyRows(client: Tx, to: string) {
  const rows = await client.payment.findMany({ where: { businessDate: { lte: new Date(to) }, mode: { not: PayMode.CREDIT } } });
  return rows.map(toRow);
}

async function balanceOf(client: Tx, pot: string) {
  const today = todayInIndia();
  return potBalances(await moneyRows(client, today), today, today).find((p) => p.pot === pot)?.closingPaise ?? 0n;
}

function entryDate(value: unknown) {
  const s = String(value || todayInIndia()).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s))) throw new CashError('Enter a valid date');
  if (s > todayInIndia()) throw new CashError('An entry cannot be dated in the future');
  return new Date(s);
}

export interface NewEntry {
  userId: string;
  role: 'OWNER' | 'MANAGER' | 'STAFF' | 'ACCOUNTANT';
  direction: string;
  mode: string;
  amountPaise: bigint;
  purpose?: string;
  flowKind?: string;
  date?: unknown;
  party?: string | null;
  note?: string | null;
  categoryId?: string | null;
  fundAccountId?: string | null;
  utr?: string | null;
  chequeNo?: string | null;
  confirmed?: boolean; // said yes to "drawer holds less" or "looks like a repeat"
}

function checkMode(mode: string, chequeNo?: string | null) {
  if (!(ENTRY_MODES as readonly string[]).includes(mode)) throw new CashError('Choose how the money moved');
  if (mode === 'CHEQUE' && !chequeNo?.trim()) throw new CashError('Enter the cheque number');
  return { stored: (mode === 'CHEQUE' ? 'BANK' : mode) as PayMode, cheque: mode === 'CHEQUE' };
}

/** The same money typed twice in a row is asked about, not refused. */
async function looksRepeated(tx: Tx, e: NewEntry, mode: PayMode, purpose: string) {
  return tx.payment.findFirst({
    where: {
      direction: e.direction as Direction,
      mode,
      amountPaise: e.amountPaise,
      purpose,
      party: e.party?.trim() || null,
      reversedOfId: null,
      createdAt: { gte: new Date(Date.now() - 10 * 60_000) },
    },
  });
}

export async function recordEntry(tx: Tx, e: NewEntry) {
  if (e.direction !== 'IN' && e.direction !== 'OUT') throw new CashError('Say whether money came in or went out');
  if (e.amountPaise <= 0n) throw new CashError('Enter the amount');
  const { stored, cheque } = checkMode(e.mode, e.chequeNo);

  let purpose: Purpose;
  if (e.purpose) {
    const found = purposeByKey(e.purpose);
    if (!found || found.direction !== e.direction) throw new CashError('Choose what this money was for');
    purpose = found;
  } else {
    purpose = purposeFrom(e.flowKind, e.direction);
  }
  if (purpose.roles && !purpose.roles.includes(e.role)) throw new CashError(`Your login cannot record "${purpose.label}"`, 403);
  if (purpose.needsParty && e.purpose && !e.party?.trim()) throw new CashError(`Enter who this is with for "${purpose.label}"`);
  const date = entryDate(e.date);

  if (!e.confirmed) {
    if (await looksRepeated(tx, e, stored, purpose.key)) {
      throw new CashError(`${rs(e.amountPaise)} was entered a moment ago with the same details. Save it again?`, 409, true);
    }
    if (e.direction === 'OUT' && stored === PayMode.CASH) {
      const drawer = await balanceOf(tx, DRAWER);
      if (e.amountPaise > drawer) {
        throw new CashError(`The books show ${rs(drawer)} in the drawer, less than ${rs(e.amountPaise)}. Save anyway?`, 409, true);
      }
    }
  }

  const created = await tx.payment.create({
    data: {
      businessDate: date,
      refType: PayRefType.CASHBOOK,
      refId: `CB-${Date.now()}`,
      direction: e.direction as Direction,
      flowKind: purpose.flowKind as FlowKind,
      mode: stored,
      amountPaise: e.amountPaise,
      categoryId: e.categoryId || null,
      fundAccountId: stored === PayMode.CASH ? null : e.fundAccountId || null,
      utr: e.utr?.trim() || null,
      purpose: purpose.key,
      party: e.party?.trim().slice(0, 120) || null,
      note: e.note?.trim().slice(0, 255) || null,
      chequeNo: cheque ? e.chequeNo!.trim().slice(0, 40) : null,
      chequeStatus: cheque ? 'PENDING' : null,
      createdById: e.userId,
    },
  });

  const money = moneyCode(stored, e.direction);
  const incoming = e.direction === 'IN';
  await postEntry(tx, {
    date,
    refType: CASH_REF,
    refId: created.id,
    narration: `${purpose.label}${created.party ? `: ${created.party}` : ''}${created.note ? ` (${created.note})` : ''}`,
    userId: e.userId,
    lines: [
      { accountCode: incoming ? money : purpose.account, debitPaise: e.amountPaise, creditPaise: 0n },
      { accountCode: incoming ? purpose.account : money, debitPaise: 0n, creditPaise: e.amountPaise },
    ],
  });
  await log(tx, e.userId, 'CASH_ENTRY_ADDED', created, { purpose: purpose.label });
  return created;
}

const log = (tx: Tx, userId: string, action: string, p: Payment, extra: object = {}, reason?: string) =>
  writeLog({
    tx,
    userId,
    module: 'CASHBOOK',
    entityType: 'PAYMENT',
    entityId: p.id,
    action,
    reasonText: reason,
    after: { amount: Number(p.amountPaise) / 100, direction: p.direction, mode: p.mode, party: p.party, note: p.note, ...extra },
  });

/** Cash to bank, bank to cash, or one bank to another: two lines, one accounts entry. */
export async function moveMoney(
  tx: Tx,
  input: { userId: string; amountPaise: bigint; from: string; to: string; date?: unknown; note?: string | null; confirmed?: boolean },
) {
  if (input.amountPaise <= 0n) throw new CashError('Enter the amount');
  if (!input.from || !input.to || input.from === input.to) throw new CashError('Choose two different places');
  const date = entryDate(input.date);
  if (input.from === DRAWER && !input.confirmed) {
    const drawer = await balanceOf(tx, DRAWER);
    if (input.amountPaise > drawer) {
      throw new CashError(`The books show ${rs(drawer)} in the drawer. Move ${rs(input.amountPaise)} anyway?`, 409, true);
    }
  }
  const side = (pot: string) => ({
    mode: pot === DRAWER ? PayMode.CASH : PayMode.BANK,
    fundAccountId: pot === DRAWER || pot === BANK ? null : pot,
  });
  const refId = `TRF-${Date.now()}`;
  const common = {
    businessDate: date,
    refType: PayRefType.TRANSFER,
    refId,
    flowKind: FlowKind.TRANSFER,
    amountPaise: input.amountPaise,
    purpose: 'MOVE',
    note: input.note?.trim().slice(0, 255) || null,
    createdById: input.userId,
  };
  const out = await tx.payment.create({ data: { ...common, direction: Direction.OUT, ...side(input.from) } });
  await tx.payment.create({ data: { ...common, direction: Direction.IN, ...side(input.to) } });
  const toCode = input.to === DRAWER ? '1001' : '1002';
  const fromCode = input.from === DRAWER ? '1001' : '1002';
  // Bank to bank changes nothing in the books, which keep one bank account
  if (toCode !== fromCode) {
    await postEntry(tx, {
      date,
      refType: CASH_REF,
      refId: out.id,
      narration: `Moved ${input.from === DRAWER ? 'cash to bank' : 'bank to cash'}`,
      userId: input.userId,
      lines: [
        { accountCode: toCode, debitPaise: input.amountPaise, creditPaise: 0n },
        { accountCode: fromCode, debitPaise: 0n, creditPaise: input.amountPaise },
      ],
    });
  }
  await log(tx, input.userId, 'CASH_MOVED', out);
  return out;
}

/** After a settled receipt is reversed, the money leaves the bank, not the in-transit account. */
export async function unsettle(tx: Tx, original: Payment, userId: string) {
  if (!original.utrChecked || original.direction !== 'IN' || (original.mode !== 'UPI' && original.mode !== 'CARD')) return;
  await postEntry(tx, {
    date: new Date(todayInIndia()),
    refType: 'SETTLE_TRANSIT_REV',
    refId: original.id,
    narration: 'Settled receipt reversed',
    userId,
    lines: [
      { accountCode: '1009', debitPaise: original.amountPaise, creditPaise: 0n },
      { accountCode: '1002', debitPaise: 0n, creditPaise: original.amountPaise - original.chargePaise },
      ...(original.chargePaise > 0n ? [{ accountCode: '4006', debitPaise: 0n, creditPaise: original.chargePaise }] : []),
    ],
  });
}

async function mirror(tx: Tx, row: Payment, userId: string) {
  return tx.payment.create({
    data: {
      businessDate: new Date(todayInIndia()),
      refType: row.refType,
      refId: row.refId,
      direction: row.direction === 'IN' ? Direction.OUT : Direction.IN,
      flowKind: row.flowKind,
      mode: row.mode,
      amountPaise: row.amountPaise,
      categoryId: row.categoryId,
      fundAccountId: row.fundAccountId,
      utr: row.utr ? `REV-${row.utr}`.slice(0, 40) : null,
      purpose: row.purpose,
      party: row.party,
      note: row.note,
      reversedOfId: row.id,
      createdById: userId,
    },
  });
}

/** Reverse a hand-entered line or a transfer. Money belonging to a bill or loan is reversed there. */
export async function reverseEntry(tx: Tx, id: string, userId: string, reason: string) {
  if (!reason.trim()) throw new CashError('Give a reason for reversing this entry');
  const row = await tx.payment.findUnique({ where: { id } });
  if (!row) throw new CashError('Entry not found', 404);
  if (row.reversedOfId) throw new CashError('This line is itself a reversal');
  if (row.refType !== PayRefType.CASHBOOK && row.refType !== PayRefType.TRANSFER) {
    throw new CashError('This money belongs to a bill, udhari or loan. Reverse it from that record.');
  }
  const rows =
    row.refType === PayRefType.TRANSFER
      ? await tx.payment.findMany({ where: { refType: PayRefType.TRANSFER, refId: row.refId, reversedOfId: null } })
      : [row];
  if (await tx.payment.findFirst({ where: { reversedOfId: { in: rows.map((r) => r.id) } } })) {
    throw new CashError('This entry is already reversed');
  }
  let first: Payment | null = null;
  for (const r of rows) {
    const back = await mirror(tx, r, userId);
    first ??= back;
    await reverseEntries(tx, CASH_REF, r.id, userId, reason.trim());
    await unsettle(tx, r, userId);
  }
  await log(tx, userId, 'CASH_ENTRY_REVERSED', row, {}, reason.trim());
  return first!;
}

/** UPI or card money that has reached the bank, less what the gateway kept. */
export async function settleReceipt(tx: Tx, input: { id: string; userId: string; chargePaise: bigint; utr?: string | null }) {
  const row = await tx.payment.findUnique({ where: { id: input.id } });
  if (!row) throw new CashError('Receipt not found', 404);
  if (row.direction !== 'IN' || (row.mode !== 'UPI' && row.mode !== 'CARD')) {
    throw new CashError('Only UPI and card receipts wait to reach the bank');
  }
  if (input.chargePaise < 0n || input.chargePaise >= row.amountPaise) throw new CashError('The charge must be less than the amount');
  if (await tx.payment.findFirst({ where: { reversedOfId: row.id } })) throw new CashError('This receipt was reversed');
  const claimed = await tx.payment.updateMany({
    where: { id: row.id, utrChecked: false },
    data: { utrChecked: true, utrCheckedAt: new Date(), utrCheckedById: input.userId, chargePaise: input.chargePaise, utr: input.utr?.trim() || row.utr },
  });
  if (claimed.count !== 1) throw new CashError('This receipt is already marked as received');
  await postEntry(tx, {
    date: new Date(todayInIndia()),
    refType: 'SETTLE_TRANSIT',
    refId: row.id,
    narration: 'UPI or card money reached the bank',
    userId: input.userId,
    lines: [
      { accountCode: '1002', debitPaise: row.amountPaise - input.chargePaise, creditPaise: 0n },
      { accountCode: '4006', debitPaise: input.chargePaise, creditPaise: 0n },
      { accountCode: '1009', debitPaise: 0n, creditPaise: row.amountPaise },
    ],
  });
  await log(tx, input.userId, 'RECEIPT_SETTLED', row, { charge: Number(input.chargePaise) / 100 });
}

/** A hand-entered cheque clears or bounces. A bounce takes the money back out of the bank. */
export async function settleEntryCheque(tx: Tx, input: { id: string; userId: string; status: string }) {
  if (input.status !== 'CLEARED' && input.status !== 'BOUNCED') throw new CashError('Mark the cheque cleared or bounced');
  const claimed = await tx.payment.updateMany({ where: { id: input.id, chequeStatus: 'PENDING' }, data: { chequeStatus: input.status } });
  if (claimed.count !== 1) throw new CashError('This cheque is not waiting to clear');
  if (input.status === 'BOUNCED') await reverseEntry(tx, input.id, input.userId, 'Cheque bounced');
}
