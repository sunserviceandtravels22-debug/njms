// Implements: FR-SAL-09 | Screen: S-33 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §11
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { guard } from '@/server/guard';
import { markPrinted, savedInvoice } from '@/server/services/invoice';

export const dynamic = 'force-dynamic';

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    const invoice = await savedInvoice(params.id, user.id);
    if (!invoice) return NextResponse.json({ ok: false, error: 'Sale invoice not found' }, { status: 404 });
    return NextResponse.json({ ok: true, invoice });
  } catch (error: any) {
    console.error('Invoice generation error:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Failed to generate invoice' }, { status: 500 });
  }
}

/** Count a print, so later copies are marked Reprint. */
async function handlePOST(_req: NextRequest, { params }: { params: { id: string } }) {
  const sale = await db.sale.findFirst({ where: { OR: [{ id: params.id }, { invoiceNo: params.id }] }, select: { id: true } });
  if (!sale) return NextResponse.json({ ok: false, error: 'Sale invoice not found' }, { status: 404 });
  await markPrinted(sale.id);
  return NextResponse.json({ ok: true });
}

export const POST = guard('SALE_READ_WRITE', handlePOST);
