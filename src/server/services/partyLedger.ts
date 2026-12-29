// Implements: FR-CUS-08 | Screen: S-21 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §29, §6
// Everything one customer has done with the shop, read from the ledgers. Writes nothing.
import { todayInIndia } from '@/domain/dates';
import { db } from '@/server/db';
import { paiseToRupees } from '@/domain/money';
import { girviAccounts } from '@/server/services/girviAccount';
import { udhariDue } from '@/server/services/udhariDue';

export type PartyKind = 'SALE' | 'MONEY_IN' | 'MONEY_OUT' | 'GIRVI' | 'UDHARI' | 'ORDER' | 'JANGAD' | 'OLD_METAL';

export interface PartyEntry {
  date: string;
  kind: PartyKind;
  title: string;
  detail: string;
  rupees: number | null;
  href?: string;
}

const day = (d: Date) => d.toISOString().slice(0, 10);
const rupees = (p: bigint) => paiseToRupees(p);

export async function partyLedger(customerId: string) {
  const customer = await db.customer.findUnique({ where: { id: customerId } });
  if (!customer) return null;

  const [sales, girvi, credits, orders, jangad, oldMetal, metalCredits, notes] = await Promise.all([
    db.sale.findMany({ where: { customerId }, include: { items: true }, orderBy: { date: 'desc' } }),
    db.girviLoan.findMany({ where: { customerId }, include: { items: true }, orderBy: { date: 'desc' } }),
    db.customerCredit.findMany({ where: { customerId }, include: { payments: true }, orderBy: { agreementDate: 'desc' } }),
    db.customOrder.findMany({ where: { customerId }, orderBy: { orderDate: 'desc' } }),
    db.jangadVoucher.findMany({ where: { customerId }, include: { items: true }, orderBy: { issuedDate: 'desc' } }),
    db.oldGoldVoucher.findMany({ where: { customerId }, orderBy: { voucherDate: 'desc' } }),
    db.customerMetalCredit.findMany({ where: { customerId, status: 'ACTIVE' } }),
    db.customerContactLog.findMany({ where: { customerId }, orderBy: { calledAt: 'desc' }, take: 50 }),
  ]);

  // Money rows are filed under the bill, loan, udhari, order or voucher they belong to
  const refs = [
    customerId,
    ...sales.map((s) => s.invoiceNo),
    ...girvi.map((g) => g.loanNo),
    ...credits.map((c) => c.id),
    ...orders.flatMap((o) => [o.id, o.orderNo]),
    ...jangad.map((j) => j.voucherNo),
    ...oldMetal.flatMap((v) => [v.id, v.voucherNo]),
  ];
  const payments = await db.payment.findMany({ where: { refId: { in: refs } }, orderBy: [{ businessDate: 'desc' }, { createdAt: 'desc' }] });
  const accounts = await girviAccounts(girvi, new Date(todayInIndia()));

  // Advance held = what the accounts say is owed back to this customer
  const advanceLines = await db.glLine.findMany({
    where: { account: { code: '2007' }, journal: { refId: { in: [...refs, ...payments.map((p) => p.id)] } } },
    select: { debitPaise: true, creditPaise: true },
  });
  const advancePaise = advanceLines.reduce((n, l) => n + l.creditPaise - l.debitPaise, 0n);

  const openGirvi = girvi.filter((g) => ['ACTIVE', 'PARTIAL', 'OVERDUE'].includes(g.status));
  const openCredits = credits.filter((c) => c.status !== 'CLOSED' && c.status !== 'WRITTEN_OFF');
  const girviPrincipal = openGirvi.reduce((n, g) => n + accounts.get(g.id)!.principalOpenPaise, 0n);
  const girviInterest = openGirvi.reduce((n, g) => n + accounts.get(g.id)!.interestDuePaise, 0n);
  const dues = openCredits.map((c) => udhariDue(c, todayInIndia()));
  const udhari = dues.reduce((n, d) => n + d.totalPaise, 0n);
  const udhariInterestPaise = dues.reduce((n, d) => n + d.interestPaise, 0n);
  const today = todayInIndia();
  const overdueUdhari = openCredits.filter((c) => day(c.promiseDate) < today).length;
  const overdueGirvi = openGirvi.filter((g) => g.dueDate && day(g.dueDate) < today).length;

  const entries: PartyEntry[] = [
    ...sales.map((s) => ({
      date: day(s.date),
      kind: 'SALE' as const,
      title: `Bill ${s.invoiceNo}${s.status === 'COMPLETED' ? '' : ` (${s.status.toLowerCase().replace('_', ' ')})`}`,
      detail: s.items.map((i) => i.name).join(', ') + (s.promissoryCreditPaise > 0n ? ` · ₹${rupees(s.promissoryCreditPaise).toLocaleString('en-IN')} on udhari` : ''),
      rupees: rupees(s.totalPaise),
      href: `/sales?search=${s.invoiceNo}`,
    })),
    ...girvi.map((g) => ({
      date: day(g.date),
      kind: 'GIRVI' as const,
      title: `Girvi ${g.loanNo} (${g.status.toLowerCase()})`,
      detail: g.items.map((i) => i.ornamentType).join(', '),
      rupees: rupees(g.principalPaise),
      href: `/girvi?search=${g.loanNo}`,
    })),
    ...credits.map((c) => ({
      date: day(c.agreementDate),
      kind: 'UDHARI' as const,
      title: `Udhari ${c.creditNo}`,
      detail: `Promised ${day(c.promiseDate).split('-').reverse().join('/')} · ₹${rupees(c.outstandingPrincipalPaise).toLocaleString('en-IN')} still due`,
      rupees: rupees(c.principalPaise),
      href: '/credit',
    })),
    ...orders.map((o) => ({
      date: day(o.orderDate),
      kind: 'ORDER' as const,
      title: `Order ${o.orderNo} (${o.status.toLowerCase()})`,
      detail: o.ornamentTitle,
      rupees: rupees(o.customAgreedQuotedPricePaise || o.systemCalculatedEstimatePaise),
      href: '/orders/custom',
    })),
    ...jangad.map((j) => ({
      date: day(j.issuedDate),
      kind: 'JANGAD' as const,
      title: `Jangad ${j.voucherNo} (${j.status.toLowerCase().replace('_', ' ')})`,
      detail: `${j.items.length} piece(s), ${j.items.filter((i) => i.status === 'WITH_CUSTOMER').length} still with customer`,
      rupees: null,
      href: '/inventory/jangad',
    })),
    ...oldMetal.map((v) => ({
      date: day(v.voucherDate),
      kind: 'OLD_METAL' as const,
      title: `Old metal ${v.voucherNo}`,
      detail: `Gold ${(v.totalGoldGrossMg / 1000).toFixed(3)} g · Silver ${(v.totalSilverGrossMg / 1000).toFixed(3)} g`,
      rupees: rupees(v.totalAgreedPaise),
      href: '/old-gold',
    })),
    ...payments.map((p) => ({
      date: day(p.businessDate),
      kind: p.direction === 'IN' ? ('MONEY_IN' as const) : ('MONEY_OUT' as const),
      title: `${p.direction === 'IN' ? 'Received' : 'Paid out'} · ${p.mode.toLowerCase()}`,
      detail: (p.flowKind ?? 'entry').toLowerCase().replace(/_/g, ' '),
      rupees: rupees(p.amountPaise),
    })),
  ].sort((a, b) => b.date.localeCompare(a.date));

  const id = customer.identityDocNumber;
  return {
    customer: {
      id: customer.id,
      name: customer.name,
      nameHindi: customer.nameHindi,
      phone: customer.phone,
      altPhone: customer.altPhone,
      city: customer.city,
      address: customer.address,
      relation: customer.relationName ? `${customer.relationType.toLowerCase()}: ${customer.relationName}` : '',
      photoUrl: customer.photoUrl,
      // Only the last four characters of an identity number are shown here
      idProof: id ? `${customer.identityDocType ?? 'ID'} ••••${id.slice(-4)}` : null,
      tag: customer.tag,
      since: day(customer.createdAt),
      notes: customer.notes,
    },
    money: {
      girviPrincipalRupees: rupees(girviPrincipal),
      girviInterestRupees: rupees(girviInterest),
      udhariRupees: rupees(udhari),
      udhariInterestRupees: rupees(udhariInterestPaise),
      advanceRupees: rupees(advancePaise > 0n ? advancePaise : 0n),
      netRupees: rupees(girviPrincipal + girviInterest + udhari - advancePaise),
      metalCreditGrams: Number(metalCredits.reduce((n, m) => n + m.balanceFineMg, 0n)) / 1000,
      boughtRupees: rupees(sales.filter((s) => s.status !== 'CANCELLED').reduce((n, s) => n + s.totalPaise, 0n)),
      overdueUdhari,
      overdueGirvi,
    },
    entries,
    followUps: notes.map((n) => ({ date: day(n.calledAt), note: n.notes, outcome: n.callOutcome })),
  };
}
