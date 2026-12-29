// Implements: FR-INV-13 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §3
// Cancel, return and exchange undo every ledger the sale wrote to. Nothing is deleted:
// money, accounts and metal get opposite entries.
import { CreditStatus, Direction, FlowKind, ItemStatus, PayMode, PayRefType, Prisma } from '@prisma/client';
import { glAccountForPayMode } from '@/server/services/girviCompliance';
import { GlPostingService, type GlLineInput } from '@/server/services/glPosting';
import { PostingRules } from '@/server/services/postingRules';
import { syncStock } from '@/server/services/stockLedger';
import { postCost } from '@/server/services/costOfGoods';

type Tx = Prisma.TransactionClient;

export class SaleReversalError extends Error {}

export const RETURNED_MARK = '[RETURNED';
export const isReturned = (item: { name: string }) => item.name.includes(RETURNED_MARK);
export const businessToday = () => new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }));

const loadSale = async (tx: Tx, saleId: string) => {
  const sale = await tx.sale.findUnique({ where: { id: saleId }, include: { items: true } });
  if (!sale) throw new SaleReversalError('Sale record not found');
  if (sale.status === 'CANCELLED' || sale.status === 'RETURNED') {
    throw new SaleReversalError(`Sale is already ${sale.status}`);
  }
  return sale;
};
type LoadedItem = Awaited<ReturnType<typeof loadSale>>['items'][number];

/** Put a sold piece (or the pieces taken from a lot) back in stock. */
export async function restock(tx: Tx, sold: LoadedItem) {
  if (!sold.inventoryItemId) return;
  const item = await tx.inventoryItem.findUnique({ where: { id: sold.inventoryItemId } });
  if (!item) return;
  const gone = item.status === ItemStatus.SOLD;
  const wholePiece = gone && item.netWeightMg > 0 && item.netWeightMg === sold.netWeightMg;
  await tx.inventoryItem.update({
    where: { id: item.id },
    data: wholePiece
      ? { status: ItemStatus.IN_STOCK, quantity: Math.max(1, item.quantity) }
      : {
          status: ItemStatus.IN_STOCK,
          quantity: (gone ? 0 : item.quantity) + sold.piecesSold,
          grossWeightMg: (gone ? 0 : item.grossWeightMg) + sold.grossWeightMg,
          netWeightMg: (gone ? 0 : item.netWeightMg) + sold.netWeightMg,
          // A lot gave up part of its cost at the sale; it gets it back
          ...(item.trackingMode !== 'UNIQUE' && sold.costPaise !== null ? { costPaise: (item.costPaise ?? 0n) + sold.costPaise } : {}),
        },
  });
}

async function openMetalEntries(tx: Tx, saleId: string) {
  const rows = await tx.metalLedgerEntry.findMany({ where: { refType: 'SALE', refId: saleId } });
  const reversed = new Set(rows.map((r) => r.reversedOfId).filter(Boolean));
  return rows.filter((r) => !r.reversedOfId && !reversed.has(r.id));
}

export async function cancelSale(tx: Tx, saleId: string, userId: string, reason: string) {
  const sale = await loadSale(tx, saleId);
  const today = businessToday();

  const credits = await tx.customerCredit.findMany({ where: { saleId } });
  if (credits.some((c) => c.paidPrincipalPaise > 0n || c.paidInterestPaise > 0n)) {
    throw new SaleReversalError(
      'Udhari receipts exist on this bill. Use Return instead, so the money received stays recorded.',
    );
  }

  // Claim the sale first so two clicks cannot reverse it twice
  const claimed = await tx.sale.updateMany({ where: { id: saleId, status: sale.status }, data: { status: 'CANCELLED' } });
  if (claimed.count !== 1) throw new SaleReversalError('This sale was just changed on another screen');

  const backInStock = sale.items.filter((i) => !isReturned(i));
  for (const item of backInStock) await restock(tx, item);
  await syncStock(tx, backInStock.map((i) => i.inventoryItemId), { type: 'SALE_CANCEL', userId, refType: 'SALE', refId: saleId, reason });

  const payments = await tx.payment.findMany({ where: { refType: PayRefType.SALE, refId: sale.invoiceNo } });
  const done = new Set(payments.map((p) => p.reversedOfId).filter(Boolean));
  for (const p of payments.filter((p) => !p.reversedOfId && !done.has(p.id))) {
    await tx.payment.create({
      data: {
        businessDate: today,
        refType: p.refType,
        refId: p.refId,
        direction: p.direction === Direction.IN ? Direction.OUT : Direction.IN,
        flowKind: p.direction === Direction.IN ? FlowKind.REFUND : FlowKind.SALE_RECEIPT,
        mode: p.mode,
        amountPaise: p.amountPaise,
        fundAccountId: p.fundAccountId,
        reversedOfId: p.id,
        createdById: userId,
      },
    });
  }

  const journals = await tx.glJournal.findMany({
    where: { refId: sale.invoiceNo, refType: { in: ['POS_SALE', 'SALE_RETURN', 'SALE_EXCHANGE'] } },
    include: { lines: { include: { account: true } } },
  });
  for (const j of journals) {
    await GlPostingService.postJournalEntry(tx, {
      journalDate: today,
      refType: 'SALE_CANCEL',
      refId: sale.invoiceNo,
      narration: `Cancelled ${sale.invoiceNo} (reverses ${j.journalNo}): ${reason}`,
      createdById: userId,
      lines: j.lines.map((l) => ({ accountCode: l.account.code, debitPaise: l.creditPaise, creditPaise: l.debitPaise })),
    });
  }

  for (const entry of await openMetalEntries(tx, saleId)) {
    await PostingRules.reverseMetalEntry(tx, entry.id, userId, today);
  }

  for (const c of credits) {
    await tx.customerCredit.update({
      where: { id: c.id },
      data: {
        outstandingPrincipalPaise: 0n,
        status: CreditStatus.CLOSED,
        notes: `${c.notes ?? ''} [Closed: bill cancelled]`.trim(),
      },
    });
  }

  // Old gold taken on this bill becomes a free voucher again
  await tx.oldGoldVoucher.updateMany({
    where: { linkedSaleId: saleId },
    data: { linkedSaleId: null, disposition: 'CASH_PAYOUT' },
  });

  return { invoiceNo: sale.invoiceNo };
}

export interface ReturnInput {
  saleItemIds: string[]; // empty = every item still on the bill
  refundPaise: bigint;
  mode: PayMode;
  userId: string;
  reason: string;
}

export async function returnSaleItems(tx: Tx, saleId: string, input: ReturnInput) {
  const sale = await loadSale(tx, saleId);
  const today = businessToday();
  const onBill = sale.items.filter((i) => !isReturned(i));
  const items = input.saleItemIds.length ? onBill.filter((i) => input.saleItemIds.includes(i.id)) : onBill;
  if (items.length === 0) throw new SaleReversalError('No items selected for return');

  // Share of the bill (tax and discount included) that these items carry
  const allTotal = sale.items.reduce((n, i) => n + i.totalPaise, 0n);
  const thisTotal = items.reduce((n, i) => n + i.totalPaise, 0n);
  const value = allTotal > 0n ? (sale.totalPaise * thisTotal) / allTotal : 0n;

  const refund = input.mode === PayMode.CREDIT ? 0n : input.refundPaise;
  if (refund > value) throw new SaleReversalError('Refund is more than the value of the returned items');

  // Whatever is not handed back first reduces the udhari on this bill
  const credit = await tx.customerCredit.findFirst({ where: { saleId, outstandingPrincipalPaise: { gt: 0 } } });
  const owed = credit?.outstandingPrincipalPaise ?? 0n;
  const offUdhari = owed < value - refund ? owed : value - refund;

  const all = items.length === onBill.length;
  const status = all ? ('RETURNED' as const) : ('PARTIAL_RETURN' as const);
  const claimed = await tx.sale.updateMany({ where: { id: saleId, status: sale.status }, data: { status } });
  if (claimed.count !== 1) throw new SaleReversalError('This sale was just changed on another screen');

  const metal = await openMetalEntries(tx, saleId);
  for (const item of items) {
    await restock(tx, item);
    await tx.saleItem.update({ where: { id: item.id }, data: { name: `${item.name} ${RETURNED_MARK}]` } });
    const i = metal.findIndex(
      (m) => m.metal === item.metal && m.purityPpt === item.purityPpt && m.grossWeightMg === item.grossWeightMg,
    );
    if (i > -1) await PostingRules.reverseMetalEntry(tx, metal.splice(i, 1)[0].id, input.userId, today);
  }

  await syncStock(tx, items.map((i) => i.inventoryItemId), { type: 'SALE_RETURN', userId: input.userId, refType: 'SALE', refId: saleId, reason: input.reason });
  await postCost(tx, { date: today, refType: 'SALE_RETURN', invoiceNo: sale.invoiceNo, userId: input.userId, rows: items, back: true });

  if (refund > 0n) {
    await tx.payment.create({
      data: {
        businessDate: today,
        refType: PayRefType.SALE,
        refId: sale.invoiceNo,
        direction: Direction.OUT,
        flowKind: FlowKind.REFUND,
        mode: input.mode,
        amountPaise: refund,
        createdById: input.userId,
      },
    });
  }

  if (credit && offUdhari > 0n) {
    const left = owed - offUdhari;
    await tx.customerCredit.update({
      where: { id: credit.id },
      data: {
        principalPaise: credit.principalPaise - offUdhari,
        outstandingPrincipalPaise: left,
        ...(left === 0n ? { status: CreditStatus.CLOSED } : {}),
      },
    });
  }

  const reversedValue = refund + offUdhari;
  if (reversedValue > 0n) {
    const taxPart = (paise: bigint) => (sale.totalPaise > 0n ? (paise * reversedValue) / sale.totalPaise : 0n);
    const taxes: Array<[string, bigint]> = [
      ['2002', taxPart(sale.cgstPaise)],
      ['2003', taxPart(sale.sgstPaise)],
      ['2004', taxPart(sale.igstPaise)],
    ];
    const tax = taxes.reduce((n, [, p]) => n + p, 0n);
    const lines: GlLineInput[] = [
      { accountCode: '3001', debitPaise: reversedValue - tax, creditPaise: 0n },
      ...taxes.map(([accountCode, debitPaise]) => ({ accountCode, debitPaise, creditPaise: 0n })),
      { accountCode: glAccountForPayMode(input.mode), debitPaise: 0n, creditPaise: refund },
      { accountCode: '1005', debitPaise: 0n, creditPaise: offUdhari },
    ];
    await GlPostingService.postJournalEntry(tx, {
      journalDate: today,
      refType: 'SALE_RETURN',
      refId: sale.invoiceNo,
      narration: `Return on ${sale.invoiceNo}: ${input.reason}`,
      createdById: input.userId,
      lines,
    });
  }

  return { invoiceNo: sale.invoiceNo, status, count: items.length, offUdhari, refund };
}
