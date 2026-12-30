// Implements: FR-GIR-16 | Screen: S-53 | Doc: docs/plans/2026-12-30-part10b-documents-and-counter-steps.md §6
// Agreeing a price for pledged ornaments, buying them, and undoing it.
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { guard } from '@/server/guard';
import { PinGate } from '@/server/auth/pinGate';
import { buyBack, buyBackQuote, reverseBuyBack, type BuyBackInput } from '@/server/services/buyBack';
import { GirviError } from '@/server/services/girviReceipts';
import { getLiveDashboardRates } from '@/server/services/dailyRates';
import { customerPosition } from '@/server/services/customerPosition';

export const dynamic = 'force-dynamic';

const fail = (error: any) => {
  if (error instanceof GirviError || error?.name === 'UdhariError' || error?.name === 'PlaceError') {
    return NextResponse.json({ ok: false, error: error.message }, { status: error.status ?? 400 });
  }
  console.error('Buy-back error:', error);
  return NextResponse.json({ ok: false, error: 'Could not save. Nothing was changed.' }, { status: 500 });
};

/** The customer's open tickets, and today's rate as a starting point. */
export async function GET(req: NextRequest) {
  if (!(await getSessionUser())) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  const loanId = req.nextUrl.searchParams.get('loanId') ?? '';
  const first = await db.girviLoan.findUnique({ where: { id: loanId }, select: { customerId: true } });
  if (!first) return NextResponse.json({ ok: false, error: 'Girvi loan not found' }, { status: 404 });
  const [loans, customer, rates, position] = await Promise.all([
    db.girviLoan.findMany({ where: { customerId: first.customerId, status: { in: ['ACTIVE', 'PARTIAL', 'OVERDUE'] } }, include: { items: { where: { isReleased: false } } }, orderBy: { date: 'asc' } }),
    db.customer.findUniqueOrThrow({ where: { id: first.customerId }, select: { id: true, name: true, phone: true } }),
    getLiveDashboardRates(),
    customerPosition(first.customerId),
  ]);
  return NextResponse.json({
    ok: true,
    data: {
      customer,
      udhariRupees: (position?.input.udhariPaise ?? 0) / 100,
      goldRate: rates.girviBenchmarkGoldPerGram,
      silverRate: rates.girviBenchmarkSilverPerGram,
      loans: loans.map((l) => ({
        id: l.id,
        loanNo: l.loanNo,
        items: l.items.map((i) => ({ id: i.id, name: i.ornamentType, metal: i.metal, purity: i.purity, grossGrams: i.grossWeightMg / 1000, stoneGrams: i.stoneWeightMg / 1000 })),
      })),
    },
  });
}

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    const body = await req.json();

    if (body.action === 'reverse') {
      if (user.role !== 'OWNER') {
        const pin = await PinGate.authorize({ currentUser: user as any, requiredTier: 'OWNER', pin: body.pin });
        if (!pin.authorized) return NextResponse.json({ ok: false, error: pin.error || 'The owner PIN is needed' }, { status: 403 });
      }
      const done = await db.$transaction((tx) => reverseBuyBack(tx, { voucherId: String(body.voucherId || ''), reason: String(body.reason || ''), userId: user.id }), { timeout: 30_000 });
      return NextResponse.json({ ok: true, message: `${done.number} undone: the ornaments are pledged again` });
    }

    const input: BuyBackInput = { ...body, userId: user.id };
    if (body.action === 'quote') {
      const q = await buyBackQuote(db, input);
      return NextResponse.json({
        ok: true,
        data: {
          pricePaise: q.pricePaise,
          duesPaise: q.duesPaise,
          excessPaise: q.excessPaise,
          shortPaise: q.shortPaise,
          marketValuePaise: q.marketValuePaise,
          restCount: q.restCount,
          loans: q.loans.map((l, i) => ({ loanNo: l.loanNo, principalPaise: Number(l.principalPaise), interestPaise: q.dueInterest[i] })),
          items: q.items.map((i) => ({ id: i.id, name: i.name, netMg: i.netMg, purityPct: i.purityPct, pricePaise: i.pricePaise })),
        },
      });
    }

    // Buying a borrower's own pledge needs the owner's word
    if (user.role !== 'OWNER') {
      const pin = await PinGate.authorize({ currentUser: user as any, requiredTier: 'OWNER', pin: body.pin });
      if (!pin.authorized) return NextResponse.json({ ok: false, error: pin.error || 'The owner PIN is needed' }, { status: 403 });
    }
    const done = await db.$transaction((tx) => buyBack(tx, { ...input, approvedBy: user.role === 'OWNER' ? (user as any).name ?? 'Owner' : 'Owner (PIN)' }), { timeout: 30_000 });
    return NextResponse.json({ ok: true, message: `${done.number} saved`, data: { voucherId: done.voucherId, number: done.number } });
  } catch (error) {
    return fail(error);
  }
}

export const POST = guard('PAYMENT_TAKE', handlePOST, { once: true });
