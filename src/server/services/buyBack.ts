// Implements: FR-GIR-16 | Screen: S-53 | Doc: docs/plans/2026-12-30-part10b-documents-and-counter-steps.md §6
// A borrower sells pledged ornaments to the shop: the loan is paid from the price, the
// purchase is recorded like any old metal, and only the difference goes through the drawer.
// Call writes inside one transaction.
import { Direction, FlowKind, GirviStatus, PayMode, PayRefType, type Prisma } from '@prisma/client';
import { todayInIndia } from '@/domain/dates';
import { fineMg, priceOf, shareOut } from '@/domain/girvi/buyBack';
import { parsePurityToPctAndPpt } from '@/domain/girvi/girviValuation';
import { shopRulesFrom } from '@/domain/settings/shopRules';
import { db } from '@/server/db';
import { writeLog } from '@/server/services/activityLog';
import { getLiveDashboardRates } from '@/server/services/dailyRates';
import { girviAccount } from '@/server/services/girviAccount';
import { findActiveVendorHolds, glAccountForPayMode } from '@/server/services/girviCompliance';
import { GirviError, payModeOf, receiveGirviMoney, reverseGirviReceipt } from '@/server/services/girviReceipts';
import { GlPostingService } from '@/server/services/glPosting';
import { dayNumber } from '@/server/services/numbers';
import { cancelPapers } from '@/server/services/papers';
import { PostingRules } from '@/server/services/postingRules';
import { takeIntoStock } from '@/server/services/stockIntake';
import { receivePayment } from '@/server/services/udhariPayments';

type Tx = Prisma.TransactionClient;
type Client = Tx | typeof db;

export type Difference = 'PAY' | 'ADVANCE' | 'COLLECT' | 'UDHARI' | 'WAIVE' | 'KEEP_OPEN';

export interface BuyBackInput {
  customerId: string;
  itemIds: string[];
  goldRatePaise: number; // agreed, per gram of fine metal
  silverRatePaise: number;
  /** Re-weighed or re-tested in front of them */
  changes?: Record<string, { grossMg?: number; stoneMg?: number; purityPct?: number }>;
  difference?: Difference;
  mode?: string;
  ownershipDeclared?: boolean;
  adultConfirmed?: boolean;
  witness?: string;
  sellerName?: string; // a nominee or heir
  keepForResale?: string[];
  clearUdhari?: boolean;
  userId: string;
  approvedBy?: string;
}

const metalOf = (m: string) => (m === 'SILVER' ? ('SILVER' as const) : ('GOLD' as const));
const OPEN: GirviStatus[] = [GirviStatus.ACTIVE, GirviStatus.PARTIAL, GirviStatus.OVERDUE];

/** Everything the counter needs to agree a price. Writes nothing. */
export async function buyBackQuote(client: Client, input: BuyBackInput) {
  if (!input.itemIds?.length) throw new GirviError('Choose the ornaments being sold');
  if (!(input.goldRatePaise > 0) && !(input.silverRatePaise > 0)) throw new GirviError('Enter the agreed rate');
  const chosen = await client.girviItem.findMany({ where: { id: { in: input.itemIds } }, include: { girviLoan: { include: { items: true, customer: true } } } });
  if (chosen.length !== input.itemIds.length) throw new GirviError('Some ornaments were not found', 404);
  if (chosen.some((i) => i.girviLoan.customerId !== input.customerId)) throw new GirviError('Every ornament must be on this customer’s own tickets');
  if (chosen.some((i) => i.isReleased)) throw new GirviError('One of these ornaments has already been given back');

  const loanMap = new Map(chosen.map((i) => [i.girviLoanId, i.girviLoan]));
  const loans = [...loanMap.values()].sort((a, b) => a.date.getTime() - b.date.getTime());
  for (const loan of loans) {
    if (!OPEN.includes(loan.status)) throw new GirviError(`${loan.loanNo} is already ${loan.status.toLowerCase()}`);
    const holds = await findActiveVendorHolds(loan.id, undefined, client as Tx);
    if (holds.length) throw new GirviError(`${loan.loanNo} is with a vendor. Get the packet back first.`, 409);
  }

  const rates = await getLiveDashboardRates();
  const market = { GOLD: Math.round(rates.girviBenchmarkGoldPerGram * 100), SILVER: Math.round(rates.girviBenchmarkSilverPerGram * 100) };
  const items = chosen.map((i) => {
    const metal = metalOf(i.metal);
    const change = input.changes?.[i.id] ?? {};
    const grossMg = change.grossMg && change.grossMg > 0 ? Math.round(change.grossMg) : i.grossWeightMg;
    const stoneMg = change.stoneMg !== undefined && change.stoneMg >= 0 ? Math.round(change.stoneMg) : i.stoneWeightMg;
    const purityPct = change.purityPct && change.purityPct > 0 ? Math.min(100, change.purityPct) : parsePurityToPctAndPpt(i.purity, metal).purityPct;
    const netMg = Math.max(0, grossMg - stoneMg);
    const ratePaise = metal === 'GOLD' ? input.goldRatePaise : input.silverRatePaise;
    if (!(ratePaise > 0)) throw new GirviError(`Enter the agreed ${metal.toLowerCase()} rate`);
    return {
      id: i.id,
      loanId: i.girviLoanId,
      name: i.ornamentType,
      metal,
      grossMg,
      stoneMg,
      netMg,
      purityPct,
      ratePaise,
      pricePaise: priceOf(netMg, purityPct, ratePaise),
      marketPaise: priceOf(netMg, purityPct, market[metal]),
    };
  });

  const today = new Date(todayInIndia());
  const dues = [];
  for (const loan of loans) {
    const account = await girviAccount(loan, today, { client: client as any });
    dues.push({ loanId: loan.id, principalPaise: Number(loan.principalPaise), interestPaise: Number(account.interestDuePaise) });
  }
  const pricePaise = items.reduce((n, i) => n + i.pricePaise, 0);
  const shared = shareOut(pricePaise, dues);
  const rest = loans.flatMap((l) => l.items.filter((i) => !i.isReleased && !input.itemIds.includes(i.id)));
  const restValuePaise = rest.reduce((n, i) => {
    const metal = metalOf(i.metal);
    return n + priceOf(Math.max(0, i.grossWeightMg - i.stoneWeightMg), parsePurityToPctAndPpt(i.purity, metal).purityPct, market[metal]);
  }, 0);

  return {
    customer: loans[0].customer,
    loans,
    items,
    shares: shared.loans,
    duesPaise: shared.duesPaise,
    excessPaise: shared.excessPaise,
    shortPaise: shared.shortPaise,
    dueInterest: dues.map((d) => d.interestPaise),
    pricePaise,
    marketValuePaise: items.reduce((n, i) => n + i.marketPaise, 0),
    marketGoldPaise: market.GOLD,
    restCount: rest.length,
    restValuePaise,
  };
}

async function freshLoan(tx: Tx, id: string) {
  return tx.girviLoan.findUniqueOrThrow({ where: { id }, include: { items: true, customer: true } });
}

export async function buyBack(tx: Tx, input: BuyBackInput) {
  // Both declarations: these are theirs, and they are old enough to sell
  if (!input.ownershipDeclared) throw new GirviError('The seller must declare the ornaments are their own');
  if (!input.adultConfirmed) throw new GirviError('The seller must be 18 or over');
  const quote = await buyBackQuote(tx, input);
  const rules = shopRulesFrom({ 'shop.rules': (await tx.setting.findUnique({ where: { key: 'shop.rules' } }))?.value });
  const short = quote.shortPaise;
  const excess = quote.excessPaise;
  const difference: Difference = input.difference ?? (excess > 0 ? 'PAY' : 'COLLECT');

  if (short > 0 && !['COLLECT', 'UDHARI', 'WAIVE', 'KEEP_OPEN'].includes(difference)) throw new GirviError('Say how the shortfall is settled');
  if (excess > 0 && !['PAY', 'ADVANCE'].includes(difference)) throw new GirviError('Say what happens to the money left over');
  if (short > 0 && difference === 'KEEP_OPEN') {
    if (!quote.restCount) throw new GirviError('Nothing stays pledged, so the loan cannot stay open');
    if (short > (quote.restValuePaise * rules.girviLtvPct) / 100) throw new GirviError('The ornaments that stay do not cover what would still be owed', 409);
  }

  const today = new Date(todayInIndia());
  const number = await dayNumber(tx, 'GB', 'buy_back', today);
  const cashMode = payModeOf(input.mode);
  const receipts: Array<{ loanId: string; receiptNo: string }> = [];
  let udhariPaise = 0;
  let collectedPaise = 0;
  let waivedPaise = 0;
  const closedLoans: string[] = [];

  for (const share of quote.shares) {
    let loan = await freshLoan(tx, share.loanId);
    let interestDue = share.interestPaise;
    const take = async (principal: number, interest: number, mode: PayMode, setOffAccount?: string) => {
      if (principal + interest <= 0) return;
      const r = await receiveGirviMoney(tx, {
        loan,
        principalPaise: BigInt(principal),
        interestPaise: BigInt(interest),
        interestDuePaise: BigInt(interestDue),
        mode,
        setOffAccount,
        date: today,
        userId: input.userId,
        note: `Buy-back ${number}`,
      });
      receipts.push({ loanId: loan.id, receiptNo: r.receiptNo });
      interestDue -= interest;
      loan = await freshLoan(tx, loan.id);
    };

    // From the price: no money changes hands, the metal pays
    await take(share.fromPrice.principalPaise, share.fromPrice.interestPaise, PayMode.CREDIT, '1008');
    const owing = share.short.principalPaise + share.short.interestPaise;
    if (owing > 0 && difference !== 'KEEP_OPEN') {
      if (difference === 'COLLECT') {
        await take(share.short.principalPaise, share.short.interestPaise, cashMode);
        collectedPaise += owing;
      } else {
        await take(share.short.principalPaise, share.short.interestPaise, PayMode.CREDIT, difference === 'UDHARI' ? '1005' : '4002');
        if (difference === 'UDHARI') udhariPaise += owing;
        else waivedPaise += owing;
      }
    }

    const sold = quote.items.filter((i) => i.loanId === loan.id);
    await tx.girviItem.updateMany({ where: { id: { in: sold.map((i) => i.id) } }, data: { isReleased: true, releasedAt: today, locationId: null } });
    await PostingRules.postGirviRedeem(tx, {
      loanId: loan.id,
      businessDate: today,
      items: sold.map((i) => {
        const ppt = Math.round(i.purityPct * 10);
        return { metal: i.metal, purityPpt: ppt, grossWeightMg: i.grossMg, fineWeightMg: fineMg(i.netMg, i.purityPct) };
      }),
      receivedPaise: BigInt(share.fromPrice.principalPaise + share.fromPrice.interestPaise),
      byUserId: input.userId,
    });
    if (loan.status === GirviStatus.REDEEMED) {
      closedLoans.push(loan.id);
      // Nothing left to hand back closes the ticket; otherwise the rest waits to be collected
      if (!(await tx.girviItem.count({ where: { girviLoanId: loan.id, isReleased: false } }))) {
        await tx.girviLoan.update({ where: { id: loan.id }, data: { handoverState: 'SETTLED', handedOverAt: today } });
      }
    }
  }

  const voucher = await tx.oldGoldVoucher.create({
    data: {
      voucherNo: number,
      voucherDate: today,
      customerId: quote.customer.id,
      customerName: quote.customer.name,
      customerPhone: quote.customer.phone,
      totalGoldGrossMg: quote.items.filter((i) => i.metal === 'GOLD').reduce((n, i) => n + i.grossMg, 0),
      totalSilverGrossMg: quote.items.filter((i) => i.metal === 'SILVER').reduce((n, i) => n + i.grossMg, 0),
      totalSuggestedPaise: BigInt(quote.marketValuePaise),
      totalAgreedPaise: BigInt(quote.pricePaise),
      variancePaise: BigInt(quote.pricePaise - quote.marketValuePaise),
      disposition: 'BUY_BACK',
      paymentMode: cashMode,
      createdById: input.userId,
      items: {
        create: quote.items.map((i) => ({
          metal: i.metal,
          category: i.name.slice(0, 60),
          description: i.name.slice(0, 120),
          grossWeightMg: i.grossMg,
          stoneWeightMg: i.stoneMg,
          netWeightMg: i.netMg,
          purityLabel: `${Math.round(i.purityPct * 10) / 10}%`,
          testedPurityPpt: Math.round(i.purityPct * 10),
          meltLossBp: 0,
          fineWeightMg: fineMg(i.netMg, i.purityPct),
          benchmarkRatePaisePerGram: BigInt(i.ratePaise),
          suggestedValuePaise: BigInt(i.marketPaise),
          agreedPricePaise: BigInt(i.pricePaise),
          status: 'IN_SCRAP_LOCKER',
        })),
      },
    },
    include: { items: true },
  });
  for (const item of voucher.items) {
    await PostingRules.postOldGoldPurchase(tx, {
      voucherId: voucher.id,
      businessDate: today,
      metal: item.metal === 'SILVER' ? 'SILVER' : 'GOLD',
      purityPpt: item.testedPurityPpt,
      grossWeightMg: item.grossWeightMg,
      fineWeightMg: item.fineWeightMg,
      paidPaise: item.agreedPricePaise,
      byUserId: input.userId,
    });
  }

  // What is left after the loans is the seller's: paid out now, or kept as their advance
  let excessPaymentId: string | null = null;
  if (excess > 0) {
    if (difference === 'PAY') {
      const paid = await tx.payment.create({
        data: { businessDate: today, refType: PayRefType.OLD_GOLD, refId: voucher.id, direction: Direction.OUT, flowKind: FlowKind.OLD_GOLD_PAYOUT, mode: cashMode, amountPaise: BigInt(excess), party: quote.customer.name, note: number, createdById: input.userId },
      });
      excessPaymentId = paid.id;
    }
    await GlPostingService.postJournalEntry(tx, {
      journalDate: today,
      refType: 'OLD_GOLD',
      refId: number,
      narration: `Bought from pledge ${number}: difference to ${quote.customer.name}`,
      createdById: input.userId,
      lines: [
        { accountCode: '1008', debitPaise: BigInt(excess), creditPaise: 0n },
        { accountCode: difference === 'PAY' ? glAccountForPayMode(cashMode) : '2007', debitPaise: 0n, creditPaise: BigInt(excess) },
      ],
    });
  }

  let creditId: string | null = null;
  if (udhariPaise > 0) {
    const credit = await tx.customerCredit.create({
      data: {
        creditNo: `CR-${number}`,
        customerId: quote.customer.id,
        principalPaise: BigInt(udhariPaise),
        outstandingPrincipalPaise: BigInt(udhariPaise),
        agreementDate: today,
        promiseDate: new Date(today.getTime() + rules.udhariDueDays * 86_400_000),
        notes: `Short on buy-back ${number}`,
        createdById: input.userId,
      },
    });
    creditId = credit.id;
  }

  // Their udhari, paid out of what they were just given
  let udhariClearedPaise = 0;
  if (input.clearUdhari && difference === 'PAY' && excess > 0) {
    let left = BigInt(excess);
    const credits = await tx.customerCredit.findMany({ where: { customerId: quote.customer.id, status: { in: ['OPEN', 'PARTIAL'] } }, orderBy: { promiseDate: 'asc' } });
    for (const c of credits) {
      if (left <= 0n) break;
      const amount = left < c.outstandingPrincipalPaise ? left : c.outstandingPrincipalPaise;
      await receivePayment(tx, { creditId: c.id, userId: input.userId, isOwner: true, roundOffPaise: 0n, choice: 'INTEREST_FIRST', amountPaise: amount, mode: cashMode, notes: `From buy-back ${number}` });
      left -= amount;
      udhariClearedPaise += Number(amount);
    }
  }

  // Pieces the shop will sell again get tags; the rest stays as old metal
  const keep = new Set(input.keepForResale ?? []);
  const kept = quote.items.filter((i) => keep.has(i.id));
  if (kept.length) {
    await takeIntoStock(tx, {
      source: 'OLD_METAL',
      userId: input.userId,
      refType: 'BUY_BACK',
      batchId: number,
      pieces: kept.map((i) => ({
        name: i.name,
        category: i.name.slice(0, 60),
        metal: i.metal,
        purityPpt: Math.round(i.purityPct * 10),
        grossMg: i.grossMg,
        stoneMg: i.stoneMg,
        netMg: i.netMg,
        quantity: 1,
        huid: null,
        costPaise: BigInt(i.pricePaise),
        makingType: 'PER_GRAM' as const,
        makingPaise: 0n,
      })),
    });
    for (const i of kept) {
      const row = voucher.items.find((v) => v.description === i.name.slice(0, 120) && v.grossWeightMg === i.grossMg && v.status !== 'TAKEN_TO_STOCK');
      if (row) {
        row.status = 'TAKEN_TO_STOCK';
        await tx.oldGoldItem.update({ where: { id: row.id }, data: { status: 'TAKEN_TO_STOCK' } });
      }
    }
  }

  const info = {
    loanIds: quote.loans.map((l) => l.id),
    loanNos: quote.loans.map((l) => l.loanNo),
    closedLoans,
    itemIds: quote.items.map((i) => i.id),
    principalPaise: quote.loans.reduce((n, l) => n + Number(l.principalPaise), 0),
    interestPaise: quote.dueInterest.reduce((n, i) => n + i, 0),
    setOffPaise: quote.pricePaise - excess,
    payOutPaise: excess,
    collectedPaise,
    udhariPaise,
    waivedPaise,
    udhariClearedPaise,
    balancePrincipalPaise: difference === 'KEEP_OPEN' ? short : 0,
    difference,
    receipts,
    excessPaymentId,
    creditId,
    witness: input.witness?.trim() ?? '',
    sellerName: input.sellerName?.trim() ?? '',
    marketGoldPaisePerGram: quote.marketGoldPaise,
    marketValuePaise: quote.marketValuePaise,
    approvedBy: input.approvedBy ?? '',
  };
  await tx.oldGoldVoucher.update({ where: { id: voucher.id }, data: { notes: JSON.stringify(info) } });
  await writeLog({
    tx,
    userId: input.userId,
    module: 'GIRVI',
    entityType: 'OLD_GOLD_VOUCHER',
    entityId: voucher.id,
    action: 'PLEDGE_BOUGHT_BACK',
    severity: 'WARN',
    after: { number, loans: info.loanNos.join(', '), priceRupees: quote.pricePaise / 100, duesRupees: quote.duesPaise / 100, difference },
  });

  return { voucherId: voucher.id, number, ...info };
}

/** The customer changed their mind, and the metal has not moved on. */
export async function reverseBuyBack(tx: Tx, input: { voucherId: string; reason: string; userId: string }) {
  if (!input.reason.trim()) throw new GirviError('Say why it is being undone');
  const voucher = await tx.oldGoldVoucher.findUnique({ where: { id: input.voucherId }, include: { items: true } });
  if (!voucher || voucher.disposition !== 'BUY_BACK') throw new GirviError('This purchase cannot be undone here', 404);
  const rules = shopRulesFrom({ 'shop.rules': (await tx.setting.findUnique({ where: { key: 'shop.rules' } }))?.value });
  const today = new Date(todayInIndia());
  const age = Math.round((today.getTime() - voucher.voucherDate.getTime()) / 86_400_000);
  if (age > rules.buyBackReverseDays) throw new GirviError(`It can be undone only within ${rules.buyBackReverseDays} day(s)`);
  if (voucher.items.some((i) => i.status !== 'IN_SCRAP_LOCKER')) throw new GirviError('Some of the metal has already gone to stock or the refinery', 409);

  const info = JSON.parse(voucher.notes || '{}') as Awaited<ReturnType<typeof buyBack>>;
  if (info.udhariClearedPaise) throw new GirviError('Udhari was paid from this money. Reverse that receipt first.', 409);
  if (info.creditId && (await tx.creditPayment.count({ where: { creditId: info.creditId, reversedAt: null } }))) throw new GirviError('The udhari made for the shortfall already has money on it', 409);
  const loans = await tx.girviLoan.findMany({ where: { id: { in: info.loanIds } }, include: { items: true } });
  for (const loan of loans) {
    if (loan.handoverState === 'SETTLED' && loan.items.some((i) => !info.itemIds.includes(i.id))) {
      throw new GirviError(`The rest of ${loan.loanNo} has been handed back, so this cannot be undone`, 409);
    }
  }

  await tx.girviLoan.updateMany({ where: { id: { in: info.loanIds }, handoverState: 'SETTLED' }, data: { handoverState: 'ACTIVE' } });
  for (const r of [...info.receipts].reverse()) {
    await reverseGirviReceipt(tx, { loanId: r.loanId, receiptNo: r.receiptNo, reason: input.reason, userId: input.userId });
  }

  // The sold ornaments are pledged again
  for (const loan of loans) {
    const sold = loan.items.filter((i) => info.itemIds.includes(i.id));
    await tx.girviItem.updateMany({ where: { id: { in: sold.map((i) => i.id) } }, data: { isReleased: false, releasedAt: null } });
    await PostingRules.postGirviOpen(tx as never, {
      loanId: loan.id,
      businessDate: today,
      disbursedPaise: 0n,
      byUserId: input.userId,
      items: sold.map((i) => {
        const metal = metalOf(i.metal);
        const ppt = parsePurityToPctAndPpt(i.purity, metal).purityPpt;
        return { metal, purityPpt: ppt, grossWeightMg: i.grossWeightMg, fineWeightMg: Math.round((i.netWeightMg * ppt) / 1000) };
      }),
    });
  }

  if (info.payOutPaise > 0) {
    let account = '2007';
    if (info.excessPaymentId) {
      const paid = await tx.payment.findUniqueOrThrow({ where: { id: info.excessPaymentId } });
      account = glAccountForPayMode(paid.mode);
      await tx.payment.create({
        data: { businessDate: today, refType: paid.refType, refId: paid.refId, direction: Direction.IN, flowKind: paid.flowKind, mode: paid.mode, amountPaise: paid.amountPaise, reversedOfId: paid.id, note: `${voucher.voucherNo} undone: ${input.reason}`.slice(0, 255), createdById: input.userId },
      });
    }
    await GlPostingService.postJournalEntry(tx, {
      journalDate: today,
      refType: 'OLD_GOLD_REVERSAL',
      refId: voucher.voucherNo,
      narration: `Buy-back ${voucher.voucherNo} undone: ${input.reason}`,
      createdById: input.userId,
      lines: [
        { accountCode: account, debitPaise: BigInt(info.payOutPaise), creditPaise: 0n },
        { accountCode: '1008', debitPaise: 0n, creditPaise: BigInt(info.payOutPaise) },
      ],
    });
  }

  const entries = await tx.metalLedgerEntry.findMany({ where: { refType: 'OLD_GOLD', refId: voucher.id, reversedOfId: null }, select: { id: true } });
  for (const e of entries) await PostingRules.reverseMetalEntry(tx as never, e.id, input.userId, today);
  if (info.creditId) await tx.customerCredit.update({ where: { id: info.creditId }, data: { status: 'CLOSED', outstandingPrincipalPaise: 0n, notes: `Buy-back ${voucher.voucherNo} undone` } });
  await tx.oldGoldItem.updateMany({ where: { voucherId: voucher.id }, data: { status: 'RETURNED_TO_CUSTOMER' } });
  await tx.oldGoldVoucher.update({ where: { id: voucher.id }, data: { disposition: 'REVERSED' } });
  await cancelPapers(tx, 'BUY_BACK', voucher.id);
  await writeLog({ tx, userId: input.userId, module: 'GIRVI', entityType: 'OLD_GOLD_VOUCHER', entityId: voucher.id, action: 'BUY_BACK_UNDONE', severity: 'WARN', reasonText: input.reason, after: { number: voucher.voucherNo } });
  return { number: voucher.voucherNo };
}
