// Implements: FR-SRC-01 | Component: C-20 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §8
// One way of matching a customer, used by the header search and every customer picker.
import type { Prisma } from '@prisma/client';
import { parseQuery } from '@/domain/search/query';
import { closeness } from '@/domain/search/query';
import { db } from '@/server/db';

/** A phone however it was written, or every word somewhere: Hindi or English, relation, place, ID, or their papers' numbers. */
export function customerWhere(q: string): Prisma.CustomerWhereInput {
  const { words, phone } = parseQuery(q);
  if (phone) return { OR: [{ phone: { contains: phone } }, { altPhone: { contains: phone } }, { identityDocNumber: { contains: phone } }] };
  return {
    AND: words.map((w) => ({
      OR: [
        { name: { contains: w } },
        { nameHindi: { contains: w } },
        { relationName: { contains: w } },
        { city: { contains: w } },
        { locality: { contains: w } },
        { phone: { contains: w } },
        { identityDocNumber: { contains: w } },
        { sales: { some: { invoiceNo: { contains: w } } } },
        { girviLoans: { some: { loanNo: { contains: w } } } },
        { customerCredits: { some: { creditNo: { contains: w } } } },
      ],
    })),
  };
}

/** Exact phone first, then phone ending, then names that start with what was typed. */
export function bestFirst<T extends { name: string; phone: string | null }>(rows: T[], q: string) {
  const { words, phone } = parseQuery(q);
  const text = words.join(' ').toLowerCase();
  const score = (c: T) => (phone ? (c.phone === phone ? 0 : c.phone?.endsWith(phone) ? 1 : 2) : c.name.toLowerCase() === text ? 0 : c.name.toLowerCase().startsWith(text) ? 1 : 2);
  return [...rows].sort((a, b) => score(a) - score(b) || a.name.localeCompare(b.name));
}

/** When nothing matches, names spelt nearly the same. */
export async function didYouMean(q: string) {
  const { words, phone } = parseQuery(q);
  if (phone || !words.length || words.join('').length < 3) return [];
  const all = await db.customer.findMany({ select: { id: true, name: true, phone: true }, orderBy: { updatedAt: 'desc' }, take: 5000 });
  return all
    .map((c) => ({ ...c, far: closeness(words.join(' '), c.name) }))
    .filter((c) => c.far <= 2)
    .sort((a, b) => a.far - b.far)
    .slice(0, 5);
}
