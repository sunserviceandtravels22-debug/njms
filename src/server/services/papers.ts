// Implements: FR-DOC-01 | Doc: docs/plans/2026-12-30-part10b-documents-and-counter-steps.md §2-§4
// One register for every paper: built from the records, numbered, saved as printed.
import { Prisma, type Customer } from '@prisma/client';
import { db } from '@/server/db';
import { dayNumber } from '@/server/services/numbers';
import { dateText, gramText, lastFour, PAPERS, rupeeText, type CustomerCopy, type Fact, type PaperDoc, type PaperType } from '@/domain/papers/paper';
import type { LabelKey, Pair } from '@/domain/papers/words';
import { girviReceipts } from '@/server/services/girviReceiptList';
import { customerPosition } from '@/server/services/customerPosition';
import { shopRulesFrom } from '@/domain/settings/shopRules';

type Client = Prisma.TransactionClient | typeof db;

export class PaperError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : '');
const rs = (paise: bigint | number) => rupeeText(Number(paise) / 100);
const MODE: Record<string, string> = { CASH: 'Cash / नकद', UPI: 'UPI', BANK: 'Bank / बैंक', CARD: 'Card', CREDIT: 'Set off / समायोजन', CHEQUE: 'Cheque / चेक' };
const METHOD: Record<string, string> = {
  SIMPLE: 'Simple / साधारण',
  COMPOUND_MONTHLY: 'Compounded monthly / मासिक चक्रवृद्धि',
  COMPOUND_HALF_YEARLY: 'Compounded half-yearly / छमाही चक्रवृद्धि',
  COMPOUND_YEARLY: 'Compounded yearly / वार्षिक चक्रवृद्धि',
};
const found = <T>(row: T | null | undefined): T => {
  if (!row) throw new PaperError('The record for this paper was not found', 404);
  return row;
};

function partyOf(c: Pick<Customer, 'name' | 'relationName' | 'phone' | 'address' | 'city' | 'identityDocType' | 'identityDocNumber'>): Fact[] {
  const list: Fact[] = [['name', c.name]];
  if (c.relationName) list.push(['relation', c.relationName]);
  const address = [c.address, c.city].filter(Boolean).join(', ');
  if (address) list.push(['address', address]);
  if (c.phone) list.push(['phone', c.phone]);
  if (c.identityDocNumber) list.push(['idProof', `${c.identityDocType ?? 'ID'} ${lastFour(c.identityDocNumber)}`]);
  return list;
}

interface Built {
  customerId: string | null;
  date: string;
  /** The record's own number; otherwise the next in this paper's series */
  number?: string;
  customer: CustomerCopy;
  office?: Array<[string, string]>;
  title?: Pair;
}

const copy = (part: Partial<CustomerCopy> & { party: Fact[] }): CustomerCopy => ({
  facts: [],
  totals: [],
  notes: [],
  signatures: ['signCustomer', 'signShop'],
  ...part,
});

const SUBJECT_TO_CLEARING: Pair = ['चेक क्लीयर होने पर ही जमा माना जाएगा।', 'Credit is subject to the cheque clearing.'];

/** The shop's own lines about a customer: never part of the customer's copy. */
async function standing(customerId: string): Promise<Array<[string, string]>> {
  const p = await customerPosition(customerId);
  if (!p) return [];
  return [
    ['Owes in all', rs(p.owedPaise)],
    ['Metal held', rs(p.valuePaise)],
    ['Cover', p.coverPct === null ? 'no metal' : `${p.coverPct}%`],
    ['Room', rs(p.roomPaise)],
  ];
}

const loanWithPeople = (client: Client, id: string) => client.girviLoan.findUnique({ where: { id }, include: { customer: true, items: true } });

const ornamentTable = (items: Array<{ ornamentType: string; grossWeightMg: number; stoneWeightMg: number; netWeightMg: number; purity: string }>) => ({
  head: ['ornament', 'gross', 'stone', 'net', 'purity'] as LabelKey[],
  rows: items.map((i) => [i.ornamentType, gramText(i.grossWeightMg), gramText(i.stoneWeightMg), gramText(i.netWeightMg), i.purity]),
});

const BUILDERS: Record<PaperType, (client: Client, recordId: string) => Promise<Built>> = {
  async GIRVI_RECEIPT(client, recordId) {
    const [loanId, receiptNo] = recordId.split('|');
    const loan = found(await loanWithPeople(client, loanId));
    const receipt = found((await girviReceipts(loan.loanNo)).find((r) => r.receiptNo === receiptNo));
    const total = receipt.principalRupees + receipt.interestRupees;
    const totals: Fact[] = [
      ['principalPaid', rupeeText(receipt.principalRupees)],
      ['interestPaid', rupeeText(receipt.interestRupees)],
      ...(receipt.discountRupees > 0 ? ([['discount', rupeeText(receipt.discountRupees)]] as Fact[]) : []),
      ['received', rupeeText(total)],
      ['balancePrincipal', rs(loan.status === 'REDEEMED' ? 0n : loan.principalPaise)],
    ];
    return {
      customerId: loan.customerId,
      date: receipt.date,
      number: receipt.receiptNo,
      customer: copy({
        party: partyOf(loan.customer),
        facts: [['ticket', loan.loanNo], ['mode', MODE[receipt.mode] ?? receipt.mode]],
        totals,
        inWords: total,
        signatures: ['signShop'],
      }),
      office: await standing(loan.customerId),
    };
  },

  async GIRVI_RELEASE(client, loanId) {
    const loan = found(await loanWithPeople(client, loanId));
    if (loan.status !== 'REDEEMED') throw new PaperError('This loan is not paid off yet');
    const receipts = (await girviReceipts(loan.loanNo)).filter((r) => !r.reversed);
    const sum = (k: 'principalRupees' | 'interestRupees' | 'discountRupees') => receipts.reduce((n, r) => n + r[k], 0);
    const totals: Fact[] = [
      ['principalPaid', rupeeText(sum('principalRupees'))],
      ['interestPaid', rupeeText(sum('interestRupees'))],
      ...(sum('discountRupees') > 0 ? ([['discount', rupeeText(sum('discountRupees'))]] as Fact[]) : []),
      ['received', rupeeText(sum('principalRupees') + sum('interestRupees'))],
      ['balance', rupeeText(0)],
    ];
    return {
      customerId: loan.customerId,
      date: day(loan.settledAt) || day(loan.handedOverAt) || day(loan.date),
      customer: copy({
        party: partyOf(loan.customer),
        facts: [['ticket', loan.loanNo], ['date', dateText(day(loan.date))]],
        table: ornamentTable(loan.items),
        totals,
        notes: [['ऊपर लिखे सभी गहने तौलकर सही हालत में प्राप्त किए।', 'I have received all the ornaments above, weighed and in good order.']],
      }),
      office: [['Handed over', loan.handoverState === 'SETTLED' ? dateText(day(loan.handedOverAt)) : 'not yet'], ...(await standing(loan.customerId))],
    };
  },

  async GIRVI_TOPUP(client, trancheId) {
    const tranche = found(await client.girviTranche.findUnique({ where: { id: trancheId } }));
    const loan = found(await loanWithPeople(client, tranche.girviId));
    const given = await client.payment.findFirst({
      where: { refType: 'GIRVI', refId: loan.loanNo, flowKind: 'GIRVI_LOAN_OUT', createdAt: { gte: new Date(tranche.createdAt.getTime() - 15_000), lte: new Date(tranche.createdAt.getTime() + 15_000) } },
    });
    const amount = given?.amountPaise ?? tranche.principalOpenPaise;
    return {
      customerId: loan.customerId,
      date: day(tranche.startDate),
      customer: copy({
        party: partyOf(loan.customer),
        facts: [['ticket', loan.loanNo], ['interestRate', `${Number(tranche.ratePerMonthPct)}% / माह`]],
        totals: [['newAmount', rs(amount)], ['loanNow', rs(loan.principalPaise)]],
        inWords: Number(amount) / 100,
      }),
      office: await standing(loan.customerId),
    };
  },

  async GIRVI_WAIVER(client, ledgerId) {
    const row = found(await client.girviInterestLedger.findUnique({ where: { id: ledgerId } }));
    const loan = found(await loanWithPeople(client, row.girviId));
    if (row.waivedInterestPaise <= 0n) throw new PaperError('Nothing was waived in this entry');
    const by = row.waivedByUserId ? await client.user.findUnique({ where: { id: row.waivedByUserId }, select: { name: true } }) : null;
    return {
      customerId: loan.customerId,
      date: day(row.periodEnd),
      customer: copy({
        party: partyOf(loan.customer),
        facts: [['ticket', loan.loanNo]],
        totals: [['waived', rs(row.waivedInterestPaise)]],
        inWords: Number(row.waivedInterestPaise) / 100,
        signatures: ['signShop'],
      }),
      office: [['Approved by', by?.name ?? ''], ['Reason', row.waivedReason ?? '']],
    };
  },

  async GIRVI_AUCTION(client, loanId) {
    const loan = found(await loanWithPeople(client, loanId));
    const a = found(await client.girviLiquidationEvent.findUnique({ where: { loanId } }));
    return {
      customerId: loan.customerId,
      date: day(a.auctionDate),
      customer: copy({
        party: partyOf(loan.customer),
        facts: [['ticket', loan.loanNo], ['date', dateText(day(a.auctionDate))]],
        table: ornamentTable(loan.items),
        totals: [
          ['recovered', rs(a.recoveredPaise)],
          ['principal', rs(a.principalPaise)],
          ['interest', rs(a.interestPaise)],
          ['costs', rs(a.noticeCostPaise)],
          a.deficitPaise > 0n ? ['shortfall', rs(a.deficitPaise)] : ['surplus', rs(a.surplusPaise)],
        ],
      }),
      office: [['Buyer', a.buyerName ?? ''], ...(await standing(loan.customerId))],
    };
  },

  async BUY_BACK(client, voucherId) {
    const v = found(await client.oldGoldVoucher.findUnique({ where: { id: voucherId }, include: { items: true, customer: true } }));
    const info = JSON.parse(v.notes || '{}');
    const rules = shopRulesFrom({ 'shop.rules': (await client.setting.findUnique({ where: { key: 'shop.rules' } }))?.value });
    const totals: Fact[] = [
      ['price', rs(v.totalAgreedPaise)],
      ['principal', rs(info.principalPaise ?? 0)],
      ['interest', rs(info.interestPaise ?? 0)],
      ...(info.discountPaise ? ([['discount', rs(info.discountPaise)]] as Fact[]) : []),
      ['setOff', rs(info.setOffPaise ?? 0)],
      ...(info.payOutPaise ? ([[info.difference === 'ADVANCE' ? 'kept' : 'paidToYou', rs(info.payOutPaise)]] as Fact[]) : []),
      ...(info.collectedPaise ? ([['paidByYou', rs(info.collectedPaise)]] as Fact[]) : []),
      ...(info.udhariPaise ? ([['onUdhari', rs(info.udhariPaise)]] as Fact[]) : []),
      ...(info.waivedPaise ? ([['waived', rs(info.waivedPaise)]] as Fact[]) : []),
      ...(info.balancePrincipalPaise ? ([['balancePrincipal', rs(info.balancePrincipalPaise)]] as Fact[]) : []),
    ];
    return {
      customerId: v.customerId,
      date: day(v.voucherDate),
      number: v.voucherNo,
      customer: copy({
        party: v.customer ? partyOf(v.customer) : [['name', v.customerName]],
        facts: [['ticket', (info.loanNos ?? []).join(', ')], ...(info.sellerName ? ([['party', info.sellerName]] as Fact[]) : [])],
        table: {
          head: ['ornament', 'gross', 'stone', 'net', 'purity', 'rate', 'price'],
          rows: v.items.map((i) => [i.description || i.category, gramText(i.grossWeightMg), gramText(i.stoneWeightMg), gramText(i.netWeightMg), i.purityLabel, rs(i.benchmarkRatePaisePerGram), rs(i.agreedPricePaise)]),
        },
        totals,
        inWords: Number(info.payOutPaise || info.collectedPaise || v.totalAgreedPaise) / 100,
        notes: [[rules.buyBackDeclarationHi, rules.buyBackDeclarationEn]],
        signatures: ['signSeller', 'signWitness', 'signShop'],
      }),
      office: [
        ['Market rate that day', `${rs(info.marketGoldPaisePerGram ?? 0)} / g fine`],
        ['Value at market rate', rs(info.marketValuePaise ?? 0)],
        ['Margin', rs((info.marketValuePaise ?? 0) - Number(v.totalAgreedPaise))],
        ['Witness', info.witness ?? ''],
        ['Approved by', info.approvedBy ?? ''],
      ],
    };
  },

  async UDHARI_ACK(client, creditId) {
    const c = found(await client.customerCredit.findUnique({ where: { id: creditId }, include: { customer: true } }));
    const terms: Pair = c.chargeInterestIfOverdue
      ? [`वादा तिथि के बाद ${Number(c.ratePerMonthPct)}% प्रति माह ब्याज लगेगा।`, `Interest of ${Number(c.ratePerMonthPct)}% a month applies after the promised date.`]
      : ['वादा तिथि तक कोई ब्याज नहीं।', 'No interest until the promised date.'];
    return {
      customerId: c.customerId,
      date: day(c.agreementDate),
      number: c.creditNo,
      customer: copy({
        party: partyOf(c.customer),
        facts: [['promised', dateText(day(c.promiseDate))]],
        totals: [['amount', rs(c.principalPaise)]],
        inWords: Number(c.principalPaise) / 100,
        notes: [['मैं यह राशि वादा तिथि तक चुकाऊँगा/चुकाऊँगी।', 'I will pay this amount by the promised date.'], terms],
      }),
      office: await standing(c.customerId),
    };
  },

  async UDHARI_RECEIPT(client, paymentId) {
    const p = found(await client.creditPayment.findUnique({ where: { id: paymentId }, include: { credit: { include: { customer: true } } } }));
    if (p.reversedAt) throw new PaperError('This receipt was reversed');
    const c = p.credit;
    return {
      customerId: c.customerId,
      date: day(p.paymentDate),
      number: p.receiptNo ?? undefined,
      customer: copy({
        party: partyOf(c.customer),
        facts: [['ticket', c.creditNo], ['mode', p.chequeNo ? `${MODE.CHEQUE} ${p.chequeNo}` : (MODE[p.paymentMode] ?? p.paymentMode)]],
        totals: [
          ['principalPaid', rs(p.principalPaise)],
          ['interestPaid', rs(p.interestPaise)],
          ...(p.waivedInterestPaise > 0n ? ([['discount', rs(p.waivedInterestPaise)]] as Fact[]) : []),
          ['received', rs(p.amountPaise)],
          ['balancePrincipal', rs(c.outstandingPrincipalPaise)],
          ...(c.outstandingPrincipalPaise > 0n ? ([['promised', dateText(day(c.promiseDate))]] as Fact[]) : []),
        ],
        inWords: Number(p.amountPaise) / 100,
        notes: [...(p.chequeStatus === 'PENDING' ? [SUBJECT_TO_CLEARING] : []), ...(p.settlementNote ? [[p.settlementNote, p.settlementNote] as Pair] : [])],
        signatures: ['signShop'],
      }),
      office: await standing(c.customerId),
    };
  },

  async VENDOR_VOUCHER(client, settlementId) {
    const s = found(await client.repledgeSettlement.findUnique({ where: { id: settlementId } }));
    if (s.status === 'REVERSED') throw new PaperError('This payment was reversed');
    const lot = found(await client.repledgeLoan.findUnique({ where: { id: s.loanId } }));
    const paid = await client.payment.findMany({ where: { refType: 'REPLEDGE', refId: lot.id, businessDate: s.settledOn, createdAt: { gte: s.createdAt, lte: new Date(s.createdAt.getTime() + 15_000) } } });
    const part = (kind: string) => paid.filter((p) => p.flowKind === kind).reduce((n, p) => n + p.amountPaise, 0n);
    return {
      customerId: null,
      date: day(s.settledOn),
      number: s.voucherNo,
      customer: copy({
        party: [['vendor', s.vendorId]],
        facts: [['lot', lot.loanNo], ['mode', MODE[s.mode] ?? s.mode]],
        totals: [['principalPaid', rs(part('REPLEDGE_PRINCIPAL_OUT'))], ['interestPaid', rs(part('REPLEDGE_INTEREST_OUT'))], ['total', rs(s.paidPaise)]],
        inWords: Number(s.paidPaise) / 100,
        signatures: ['signReceiver', 'signShop'],
      }),
      office: [['Asked by vendor', s.vendorAskingPaise ? rs(s.vendorAskingPaise) : ''], ['Difference', s.varianceReason ?? '']],
    };
  },

  async VENDOR_RETURN(client, linkId) {
    const link = found(await client.repledgeLink.findUnique({ where: { id: linkId }, include: { loan: true } }));
    if (!link.returnedOn) throw new PaperError('This packet has not come back');
    const loan = found(await loanWithPeople(client, link.girviId));
    const ids = Array.isArray(link.itemIds) ? (link.itemIds as string[]) : [];
    return {
      customerId: null,
      date: day(link.returnedOn),
      customer: copy({
        // The financier sees the packet, never whose it is
        party: [['vendor', link.loan.vendorId]],
        facts: [['lot', link.loan.loanNo], ...(link.loan.packetSealNo ? ([['seal', link.loan.packetSealNo]] as Fact[]) : [])],
        table: ornamentTable(loan.items.filter((i) => !ids.length || ids.includes(i.id))),
        totals: [['weight', gramText(link.weightNetMg)]],
        signatures: ['signReceiver', 'signShop'],
      }),
      office: [['Customer ticket', loan.loanNo], ['Customer', loan.customer.name]],
    };
  },

  async ORDER_BOOKING(client, orderId) {
    const o = found(await client.customOrder.findUnique({ where: { id: orderId }, include: { customer: true } }));
    const price = o.customAgreedQuotedPricePaise || o.systemCalculatedEstimatePaise;
    return {
      customerId: o.customerId,
      date: day(o.orderDate),
      customer: copy({
        party: partyOf(o.customer),
        facts: [['order', o.orderNo], ['item', o.ornamentTitle], ['weight', gramText(o.targetGrossWeightMg)], ['delivery', dateText(day(o.customerPromiseDate))]],
        totals: [['price', rs(price)], ['advance', rs(o.advanceDepositPaise)], ['balance', rs(price > o.advanceDepositPaise ? price - o.advanceDepositPaise : 0n)]],
        inWords: Number(o.advanceDepositPaise) / 100,
      }),
      office: [['Estimate', rs(o.systemCalculatedEstimatePaise)], ['Karigar target', dateText(day(o.karigarTargetDate))]],
    };
  },

  async ORDER_CANCEL(client, orderId) {
    const v = found(await client.orderCancellationVoucher.findUnique({ where: { orderId } }));
    const o = found(await client.customOrder.findUnique({ where: { id: orderId }, include: { customer: true } }));
    return {
      customerId: o.customerId,
      date: day(v.cancelledDate),
      number: v.voucherNo,
      customer: copy({
        party: partyOf(o.customer),
        facts: [['order', o.orderNo], ['reason', v.reason], ...(v.metalReturnedMg ? ([['metalBack', gramText(v.metalReturnedMg)]] as Fact[]) : [])],
        totals: [['advance', rs(v.advancePaidPaise)], ['costs', rs(v.forfeitedPaise)], ['paidToYou', rs(v.refundedPaise)]],
        inWords: Number(v.refundedPaise) / 100,
      }),
    };
  },

  async KARIGAR_ISSUE(client, cardId) {
    const j = found(await client.karigarJobCard.findUnique({ where: { id: cardId }, include: { customOrder: true } }));
    return {
      customerId: null,
      date: day(j.issuedDate),
      customer: copy({
        party: [['karigar', j.karigarVendorId]],
        facts: [['order', j.customOrder.orderNo], ['item', j.customOrder.ornamentTitle], ['delivery', dateText(day(j.targetCompletionDate))]],
        totals: [['metalGiven', gramText(j.metalIssuedMg)]],
        signatures: ['signReceiver', 'signShop'],
      }),
      office: [['Fine weight', gramText(j.metalIssuedFineMg)]],
    };
  },

  async KARIGAR_RECEIPT(client, cardId) {
    const j = found(await client.karigarJobCard.findUnique({ where: { id: cardId }, include: { customOrder: true } }));
    if (j.status !== 'RECONCILED') throw new PaperError('The karigar has not returned this work yet');
    return {
      customerId: null,
      date: day(j.reconciledAt),
      customer: copy({
        party: [['karigar', j.karigarVendorId]],
        facts: [['order', j.customOrder.orderNo], ['item', j.customOrder.ornamentTitle]],
        totals: [
          ['metalGiven', gramText(j.metalIssuedMg)],
          ['net', gramText(j.finishedNetMg ?? 0)],
          ['metalBack', gramText(j.scrapReturnedMg ?? 0)],
          ['loss', gramText(j.actualLossMg ?? 0)],
          ['labour', rs(j.totalLaborPaidPaise)],
        ],
        signatures: ['signReceiver', 'signShop'],
      }),
      office: [['Loss within allowance', j.lossVariancePassed ? 'yes' : 'NO']],
    };
  },

  async CASH_VOUCHER(client, paymentId) {
    const p = found(await client.payment.findUnique({ where: { id: paymentId } }));
    if (p.refType !== 'CASHBOOK') throw new PaperError('This money belongs to another record: print it from there');
    return {
      customerId: null,
      date: day(p.businessDate),
      title: p.direction === 'IN' ? ['नकद प्राप्ति रसीद', 'Money received'] : ['भुगतान वाउचर', 'Payment voucher'],
      customer: copy({
        party: [['party', p.party ?? '—']],
        facts: [['mode', MODE[p.mode] ?? p.mode], ...(p.note ? ([['note', p.note]] as Fact[]) : [])],
        totals: [['amount', rs(p.amountPaise)]],
        inWords: Number(p.amountPaise) / 100,
        signatures: ['signReceiver', 'signShop'],
      }),
      office: [['Purpose', p.purpose ?? '']],
    };
  },

  async OLD_METAL(client, voucherId) {
    const v = found(await client.oldGoldVoucher.findUnique({ where: { id: voucherId }, include: { items: true, customer: true } }));
    const how: Record<string, string> = { CASH_PAYOUT: MODE[v.paymentMode] ?? v.paymentMode, SALE_EXCHANGE: 'Adjusted on bill / बिल में समायोजित', KHATA_CREDIT: 'Added to your account / खाते में जमा', MELT_STOCK: MODE[v.paymentMode] ?? v.paymentMode };
    const party: Fact[] = v.customer ? partyOf(v.customer) : [['name', v.customerName]];
    if (!v.customer && v.customerPanAadhaar) party.push(['idProof', lastFour(v.customerPanAadhaar)]);
    return {
      customerId: v.customerId,
      date: day(v.voucherDate),
      number: v.voucherNo,
      customer: copy({
        party,
        facts: [['mode', how[v.disposition] ?? MODE[v.paymentMode] ?? v.paymentMode]],
        table: {
          head: ['ornament', 'gross', 'stone', 'net', 'purity', 'rate', 'price'],
          rows: v.items.map((i) => [
            i.description || i.category,
            gramText(i.grossWeightMg),
            gramText(i.stoneWeightMg + i.otherDeductionMg),
            gramText(i.netWeightMg),
            i.purityLabel,
            i.netWeightMg > 0 ? rs(Math.round(Number(i.agreedPricePaise) / (i.netWeightMg / 1000))) : '',
            rs(i.agreedPricePaise),
          ]),
        },
        totals: [['total', rs(v.totalAgreedPaise)]],
        inWords: Number(v.totalAgreedPaise) / 100,
        notes: [['ये वस्तुएँ मेरी अपनी हैं और मेरी आयु 18 वर्ष से अधिक है।', 'These articles are my own and I am over 18.']],
        signatures: ['signSeller', 'signShop'],
      }),
      office: [['Suggested by rate', rs(v.totalSuggestedPaise)], ['Difference', rs(v.variancePaise)]],
    };
  },

  async MEMO_RECEIVED(client, memoId) {
    const m = found(await client.memoIn.findUnique({ where: { id: memoId }, include: { lines: true } }));
    const vendor = await client.tradePartner.findUnique({ where: { id: m.wholesalerVendorId }, select: { name: true } });
    return {
      customerId: null,
      date: day(m.receivedOn),
      number: m.shopMemoNo,
      customer: copy({
        party: [['party', vendor?.name ?? m.wholesalerVendorId]],
        facts: [['delivery', dateText(day(m.returnByDate))], ...(m.wholesalerMemoNo ? ([['number', m.wholesalerMemoNo]] as Fact[]) : [])],
        table: { head: ['item', 'pieces', 'gross', 'net', 'purity'], rows: m.lines.map((l) => [l.category, String(l.qty), gramText(l.grossMg), gramText(l.netMg), `${l.statedPurityPpt / 10}%`]) },
        totals: [['net', gramText(m.lines.reduce((n, l) => n + l.netMg, 0))]],
        notes: [['यह माल आपका है, बिकने या लौटाने तक हमारे पास है।', 'These goods remain yours until sold or returned.']],
        signatures: ['signReceiver', 'signShop'],
      }),
    };
  },

  async SUPPLIER_BILL(client, billId) {
    const b = found(await client.supplierBill.findUnique({ where: { id: billId }, include: { lines: true } }));
    const vendor = await client.tradePartner.findUnique({ where: { id: b.vendorId }, select: { name: true } });
    return {
      customerId: null,
      date: day(b.businessDate),
      number: b.billNo,
      customer: copy({
        party: [['party', vendor?.name ?? b.vendorId]],
        facts: b.vendorBillNo ? [['number', b.vendorBillNo]] : [],
        table: { head: ['item', 'pieces', 'gross', 'net', 'purity'], rows: b.lines.map((l) => [l.name, String(l.pieces), gramText(l.grossMg), gramText(l.netMg), `${l.touchPpt / 10}% touch`]) },
        totals: [['net', gramText(b.lines.reduce((n, l) => n + l.netMg, 0))], ...(b.makingPaise > 0n ? ([['labour', rs(b.makingPaise)]] as Fact[]) : [])],
        signatures: ['signReceiver', 'signShop'],
      }),
    };
  },

  async SUPPLIER_ENTRY(client, entryId) {
    const e = found(await client.supplierEntry.findUnique({ where: { id: entryId } }));
    const vendor = await client.tradePartner.findUnique({ where: { id: e.vendorId }, select: { name: true } });
    const paise = e.paise < 0n ? -e.paise : e.paise;
    const grams = Math.abs(e.fineMg || e.givenMg);
    return {
      customerId: null,
      date: day(e.businessDate),
      customer: copy({
        party: [['party', vendor?.name ?? e.vendorId]],
        facts: [...(e.note ? ([['note', e.note]] as Fact[]) : []), ...(e.ratePaise ? ([['rate', `${rs(e.ratePaise)} / g`]] as Fact[]) : [])],
        totals: [...(grams ? ([['weight', gramText(grams)]] as Fact[]) : []), ...(paise ? ([['amount', rs(paise)]] as Fact[]) : [])],
        inWords: Number(paise) / 100,
        signatures: ['signReceiver', 'signShop'],
      }),
    };
  },
};

/** The saved paper for a record, made and numbered the first time it is asked for. */
export async function paperFor(type: PaperType, recordId: string, userId: string) {
  if (!(type in PAPERS)) throw new PaperError('Unknown kind of paper');
  const existing = await db.paper.findUnique({ where: { type_recordId: { type, recordId } } });
  if (existing && !existing.cancelledAt) return existing;
  if (existing) throw new PaperError('This paper was cancelled');

  const built = await BUILDERS[type](db, recordId);
  const spec = PAPERS[type];
  const number = built.number ?? (await dayNumber(db, spec.prefix, `paper_${type}`.slice(0, 50), new Date(built.date)));
  const doc: PaperDoc = { type, title: built.title ?? (spec.title as Pair), number, date: built.date, customer: built.customer, office: (built.office ?? []).filter(([, v]) => v !== '') };
  try {
    return await db.paper.create({ data: { type, recordId, number, customerId: built.customerId, date: new Date(built.date), content: JSON.stringify(doc), createdById: userId } });
  } catch (error: any) {
    // Two people asked at once: the first one's paper is the paper
    if (error?.code === 'P2002') return (await db.paper.findUnique({ where: { type_recordId: { type, recordId } } }))!;
    throw error;
  }
}

/** A record was reversed or changed: its saved paper stays on file, marked cancelled. */
export async function cancelPapers(client: Client, type: PaperType, recordId: string) {
  const row = await client.paper.findUnique({ where: { type_recordId: { type, recordId } } });
  if (row && !row.cancelledAt) await client.paper.update({ where: { id: row.id }, data: { cancelledAt: new Date(), recordId: `${recordId}#${row.id}`.slice(0, 90) } });
}
