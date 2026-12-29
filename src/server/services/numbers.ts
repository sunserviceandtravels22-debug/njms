// Implements: FR-PLT-06 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §6
// Running numbers from a counter, so two records can never be given the same one.
import type { Prisma } from '@prisma/client';
import { db } from '@/server/db';
import { todayInIndia } from '@/domain/dates';

type Client = Prisma.TransactionClient | typeof db;

export async function nextSeq(client: Client, key: string): Promise<number> {
  const counter = await client.counter.upsert({
    where: { key },
    update: { nextValue: { increment: 1 } },
    create: { key, nextValue: 2 },
  });
  return counter.nextValue - 1;
}

/** e.g. CR-261230-0007: the prefix, the day, and a number that only goes up. */
export async function dayNumber(client: Client, prefix: string, key: string, date: string | Date = todayInIndia()) {
  const day = (typeof date === 'string' ? date : date.toISOString()).slice(2, 10).replace(/-/g, '');
  return `${prefix}-${day}-${String(await nextSeq(client, key)).padStart(4, '0')}`;
}

/**
 * One rule for every bill, wherever it is made: a tax invoice is GST-00001 and a bill
 * of supply is BOS-00001. Call inside the bill's own transaction so no number is skipped.
 */
export async function nextInvoiceNo(tx: Prisma.TransactionClient, chargesGst: boolean) {
  const row = await tx.setting.findUnique({ where: { key: 'tax.gstRegime' } });
  const taxed = chargesGst && String(row?.value || 'REGULAR').toUpperCase() === 'REGULAR';
  const seq = String(await nextSeq(tx, taxed ? 'sale_gst_invoice_no' : 'sale_nongst_invoice_no')).padStart(5, '0');
  return `${taxed ? 'GST' : 'BOS'}-${seq}`;
}
