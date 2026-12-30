// Implements: FR-VGR-04 | Screen: S-55 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §6.5
// Each financier's account: what is owed, what has been paid, and every line between you.
import { NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { todayInIndia } from '@/domain/dates';
import { vendorAccounts } from '@/server/services/vendorInterest';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!(await getSessionUser())) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  const lots = await db.repledgeLoan.findMany({ include: { links: true }, orderBy: { createdAt: 'desc' } });
  const [accounts, payments, partners] = await Promise.all([
    vendorAccounts(db, lots, todayInIndia()),
    db.payment.findMany({ where: { refType: 'REPLEDGE', refId: { in: lots.map((l) => l.id) } }, orderBy: [{ businessDate: 'asc' }, { createdAt: 'asc' }] }),
    db.tradePartner.findMany({ where: { partnerType: 'GIRVI_VENDOR' } }),
  ]);
  const names = [...new Set([...partners.map((p) => p.name), ...lots.map((l) => l.vendorId)])];
  const rows = names.map((name) => {
    const partner = partners.find((p) => p.name === name || p.id === name);
    const theirs = lots.filter((l) => l.vendorId === name || (partner && l.vendorId === partner.id));
    const open = theirs.filter((l) => l.status !== 'CLOSED');
    const principal = open.reduce((n, l) => n + Number(accounts.get(l.id)!.principalOpenPaise), 0) / 100;
    const interest = open.reduce((n, l) => n + Number(accounts.get(l.id)!.interestDuePaise), 0) / 100;
    const statement = [
      ...theirs.map((l) => ({ date: (l.date ?? l.createdAt).toISOString().slice(0, 10), what: `Lot ${l.loanNo} received`, rupees: Number(l.principalPaise) / 100 })),
      ...payments
        .filter((p) => theirs.some((l) => l.id === p.refId) && p.flowKind !== 'REPLEDGE_LOAN_IN')
        .map((p) => ({
          date: p.businessDate.toISOString().slice(0, 10),
          what: `${p.reversedOfId ? 'Reversed: ' : ''}${p.flowKind === 'REPLEDGE_PRINCIPAL_OUT' ? 'Principal paid' : p.flowKind === 'REPLEDGE_INTEREST_OUT' ? 'Interest paid' : 'Entry'}`,
          rupees: Number(p.amountPaise) / 100,
        })),
    ].sort((a, b) => a.date.localeCompare(b.date));
    return {
      name,
      phone: partner?.phone ?? null,
      ratePct: partner ? Number(partner.defaultRatePerMonthPct) : null,
      lots: open.length,
      packets: open.reduce((n, l) => n + l.links.filter((k) => !k.returnedOn).length, 0),
      principal,
      interest,
      statement,
    };
  });
  return NextResponse.json({ ok: true, data: rows.sort((a, b) => b.principal + b.interest - (a.principal + a.interest)) });
}
