// Implements: FR-CUS-06, FR-CUS-07 | Screen: S-20 | Doc: docs/plans/2026-12-29-part2-customer-list-and-360.md §5
// What each customer owes today and when they last came, for the list and its sorting.
import { db } from '@/server/db';
import { paiseToRupees } from '@/domain/money';
import { todayInIndia } from '@/domain/dates';
import { girviAccounts } from '@/server/services/girviAccount';
import { udhariDue } from '@/server/services/udhariDue';

export interface CustomerFigure {
  udhariRupees: number; // with interest today
  girviRupees: number; // with interest today
  dueRupees: number;
  overdueDays: number;
  openGirvi: number;
  boughtRupees: number;
  lastVisit: string | null;
}

const day = (d: Date) => d.toISOString().slice(0, 10);
const daysBetween = (from: string, to: string) => Math.floor((Date.parse(to) - Date.parse(from)) / 86_400_000);

export async function customerFigures(ids: string[]) {
  const today = todayInIndia();
  const [credits, loans, sales] = await Promise.all([
    db.customerCredit.findMany({ where: { customerId: { in: ids } }, include: { payments: true } }),
    db.girviLoan.findMany({ where: { customerId: { in: ids } }, include: { items: true } }),
    db.sale.findMany({ where: { customerId: { in: ids }, status: { not: 'CANCELLED' } }, select: { customerId: true, date: true, totalPaise: true } }),
  ]);
  const open = loans.filter((l) => ['ACTIVE', 'PARTIAL', 'OVERDUE'].includes(l.status));
  const accounts = await girviAccounts(open, new Date(today));

  const figures = new Map<string, CustomerFigure>(
    ids.map((id) => [id, { udhariRupees: 0, girviRupees: 0, dueRupees: 0, overdueDays: 0, openGirvi: 0, boughtRupees: 0, lastVisit: null }]),
  );
  const visited = (f: CustomerFigure, on: string) => {
    if (!f.lastVisit || on > f.lastVisit) f.lastVisit = on;
  };
  const late = (f: CustomerFigure, due: Date | null) => {
    if (due && day(due) < today) f.overdueDays = Math.max(f.overdueDays, daysBetween(day(due), today));
  };

  for (const c of credits) {
    const f = figures.get(c.customerId)!;
    visited(f, day(c.agreementDate));
    if (c.status === 'CLOSED' || c.status === 'WRITTEN_OFF') continue;
    f.udhariRupees += paiseToRupees(udhariDue(c, today).totalPaise);
    late(f, c.promiseDate);
  }
  for (const l of loans) visited(figures.get(l.customerId)!, day(l.date));
  for (const l of open) {
    const f = figures.get(l.customerId)!;
    f.openGirvi++;
    f.girviRupees += paiseToRupees(accounts.get(l.id)!.totalPayablePaise);
    late(f, l.dueDate);
  }
  for (const s of sales) {
    const f = figures.get(s.customerId!)!;
    f.boughtRupees += paiseToRupees(s.totalPaise);
    visited(f, day(s.date));
  }
  for (const f of figures.values()) f.dueRupees = Math.round((f.udhariRupees + f.girviRupees) * 100) / 100;
  return figures;
}

export const CUSTOMER_SORTS = ['due', 'late', 'recent', 'quiet', 'buyer', 'name'] as const;
export type CustomerSort = (typeof CUSTOMER_SORTS)[number];

export function compareCustomers(sort: CustomerSort, a: { name: string; f: CustomerFigure }, b: { name: string; f: CustomerFigure }) {
  if (sort === 'due') return b.f.dueRupees - a.f.dueRupees;
  if (sort === 'late') return b.f.overdueDays - a.f.overdueDays;
  if (sort === 'recent') return (b.f.lastVisit ?? '').localeCompare(a.f.lastVisit ?? '');
  if (sort === 'quiet') return (a.f.lastVisit ?? '').localeCompare(b.f.lastVisit ?? '');
  if (sort === 'buyer') return b.f.boughtRupees - a.f.boughtRupees;
  return a.name.localeCompare(b.name);
}
