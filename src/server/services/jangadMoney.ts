// Implements: FR-INV-11 | Screen: S-25 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §31
// Jangad deposits are the customer's money held by the shop (2007). A piece leaves jangad
// only by coming back, being billed, or being declared lost and owed.
import { Direction, FlowKind, PayMode, PayRefType, type Prisma } from '@prisma/client';
import { glAccountForPayMode } from '@/server/services/girviCompliance';
import { GlPostingService } from '@/server/services/glPosting';
import { businessToday } from '@/server/services/saleReversal';
import { dayNumber } from '@/server/services/numbers';

type Tx = Prisma.TransactionClient;
interface Voucher {
  voucherNo: string;
  securityDepositPaise: bigint;
}

const payMode = (mode?: string): PayMode =>
  (['UPI', 'BANK', 'CARD'].includes(String(mode).toUpperCase()) ? String(mode).toUpperCase() : 'CASH') as PayMode;

async function moveDeposit(tx: Tx, voucherNo: string, paise: bigint, incoming: boolean, userId: string, mode?: string) {
  const paidBy = payMode(mode);
  await tx.payment.create({
    data: {
      businessDate: businessToday(),
      refType: PayRefType.SALE,
      refId: voucherNo,
      direction: incoming ? Direction.IN : Direction.OUT,
      flowKind: incoming ? FlowKind.ORDER_ADVANCE : FlowKind.REFUND,
      mode: paidBy,
      amountPaise: paise,
      createdById: userId,
    },
  });
  const money = glAccountForPayMode(paidBy);
  await GlPostingService.postJournalEntry(tx, {
    journalDate: businessToday(),
    refType: incoming ? 'JANGAD_DEPOSIT' : 'JANGAD_REFUND',
    refId: voucherNo,
    narration: `Jangad ${voucherNo} deposit ${incoming ? 'received' : 'returned'}`,
    createdById: userId,
    lines: [
      { accountCode: incoming ? money : '2007', debitPaise: paise, creditPaise: 0n },
      { accountCode: incoming ? '2007' : money, debitPaise: 0n, creditPaise: paise },
    ],
  });
}

export async function receiveDeposit(tx: Tx, voucher: Voucher, userId: string, mode?: string) {
  if (voucher.securityDepositPaise > 0n) {
    await moveDeposit(tx, voucher.voucherNo, voucher.securityDepositPaise, true, userId, mode);
  }
}

/** Deposit recorded as money received and not yet returned or used. */
export async function depositHeld(tx: Tx, voucherNo: string): Promise<bigint> {
  const lines = await tx.glLine.findMany({
    where: { journal: { refId: voucherNo, refType: { startsWith: 'JANGAD_' } }, account: { code: '2007' } },
  });
  return lines.reduce((n, l) => n + l.creditPaise - l.debitPaise, 0n);
}

export async function refundDeposit(tx: Tx, voucherNo: string, paise: bigint, userId: string, mode?: string) {
  if (paise <= 0n) return;
  const held = await depositHeld(tx, voucherNo);
  if (paise > held) throw new Error(`Only ₹${Number(held) / 100} of deposit is recorded on this jangad`);
  await moveDeposit(tx, voucherNo, paise, false, userId, mode);
}

/** Lost pieces become money the customer owes, after using any deposit held. */
export async function chargeLostPieces(tx: Tx, voucherNo: string, customerId: string, valuePaise: bigint, userId: string) {
  if (valuePaise <= 0n) return { owedPaise: 0n };
  const held = await depositHeld(tx, voucherNo);
  const used = held < valuePaise ? held : valuePaise;
  const owedPaise = valuePaise - used;
  const today = businessToday();
  if (owedPaise > 0n) {
    await tx.customerCredit.create({
      data: {
        creditNo: await dayNumber(tx, `CR-${voucherNo}`, 'udhari_no'),
        customerId,
        principalPaise: owedPaise,
        outstandingPrincipalPaise: owedPaise,
        agreementDate: today,
        promiseDate: today,
        notes: `Jangad ${voucherNo} not returned`,
        createdById: userId,
      },
    });
  }
  await GlPostingService.postJournalEntry(tx, {
    journalDate: today,
    refType: 'JANGAD_LOSS',
    refId: voucherNo,
    narration: `Jangad ${voucherNo} pieces not returned`,
    createdById: userId,
    lines: [
      { accountCode: '2007', debitPaise: used, creditPaise: 0n },
      { accountCode: '1005', debitPaise: owedPaise, creditPaise: 0n },
      { accountCode: '3001', debitPaise: 0n, creditPaise: valuePaise },
    ],
  });
  return { owedPaise };
}

/** A billed piece closes its line on the customer's jangad. */
export async function markBilled(tx: Tx, inventoryItemId: string, customerId: string | null, saleId: string) {
  const line = customerId
    ? await tx.jangadItem.findFirst({ where: { inventoryItemId, status: 'WITH_CUSTOMER', voucher: { customerId } } })
    : null;
  if (!line) return false;
  await tx.jangadItem.update({
    where: { id: line.id },
    data: { status: 'BOUGHT_IN_SALE', returnedAt: new Date(), convertedSaleId: saleId },
  });
  const open = await tx.jangadItem.count({ where: { voucherId: line.voucherId, status: 'WITH_CUSTOMER' } });
  await tx.jangadVoucher.update({ where: { id: line.voucherId }, data: { status: open ? 'PARTIALLY_SETTLED' : 'CLOSED' } });
  return true;
}
