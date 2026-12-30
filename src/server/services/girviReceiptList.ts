// Implements: FR-GIR-11 | Screen: S-52 | Doc: docs/plans/2026-12-30-part10b-documents-and-counter-steps.md §4
// One line per receipt, put together from its principal and interest payments.
import { PayRefType } from '@prisma/client';
import { db } from '@/server/db';

export interface GirviReceiptRow {
  receiptNo: string;
  date: string;
  mode: string;
  principalRupees: number;
  interestRupees: number;
  discountRupees: number;
  reversed: boolean;
}

export async function girviReceipts(loanNo: string): Promise<GirviReceiptRow[]> {
  const rows = await db.payment.findMany({
    where: { refType: PayRefType.GIRVI, refId: loanNo, direction: 'IN', note: { startsWith: 'GR-' } },
    orderBy: { createdAt: 'asc' },
  });
  const [reversals, waivers] = await Promise.all([
    db.payment.findMany({ where: { reversedOfId: { in: rows.map((r) => r.id) } }, select: { reversedOfId: true } }),
    db.girviInterestLedger.findMany({ where: { paymentId: { in: rows.map((r) => r.id) }, waivedInterestPaise: { gt: 0 } } }),
  ]);
  const gone = new Set(reversals.map((r) => r.reversedOfId));
  const out = new Map<string, GirviReceiptRow>();
  for (const r of rows) {
    const receiptNo = r.note!.split(' ')[0];
    const line = out.get(receiptNo) ?? {
      receiptNo,
      date: r.businessDate.toISOString().slice(0, 10),
      mode: r.mode,
      principalRupees: 0,
      interestRupees: 0,
      discountRupees: 0,
      reversed: false,
    };
    if (r.flowKind === 'GIRVI_PRINCIPAL_IN') line.principalRupees += Number(r.amountPaise) / 100;
    else line.interestRupees += Number(r.amountPaise) / 100;
    line.discountRupees += Number(waivers.find((w) => w.paymentId === r.id)?.waivedInterestPaise ?? 0n) / 100;
    if (gone.has(r.id)) line.reversed = true;
    out.set(receiptNo, line);
  }
  return [...out.values()];
}
