// Implements: FR-CRD-04 | Screen: S-40 | Doc: docs/plans/2026-12-29-part3-bills-receipts-khata-calculations.md §5
// Udhari accounts still on the earlier interest rule, with both figures side by side.
// Nothing changes until the owner switches an account.
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { writeAuditLog } from '@/server/audit';
import { guard } from '@/server/guard';
import { todayInIndia } from '@/domain/dates';
import { paiseToRupees } from '@/domain/money';
import { udhariInterest } from '@/server/services/udhariDue';

export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  const today = todayInIndia();
  const credits = await db.customerCredit.findMany({
    where: { interestRule: 'RESTART', status: { in: ['OPEN', 'PARTIAL', 'OVERDUE'] } },
    include: { payments: true, customer: { select: { name: true } } },
    orderBy: { agreementDate: 'asc' },
  });

  const rows = credits.map((c) => {
    const now = udhariInterest(c, today, 'RESTART').accruedInterestPaise;
    const next = udhariInterest(c, today, 'CONTINUOUS').accruedInterestPaise;
    return {
      id: c.id,
      creditNo: c.creditNo,
      customer: c.customer.name,
      principalRupees: paiseToRupees(c.outstandingPrincipalPaise),
      interestNowRupees: paiseToRupees(now),
      interestNewRupees: paiseToRupees(next),
      changeRupees: paiseToRupees(next - now),
    };
  });
  return NextResponse.json({ ok: true, data: rows, asOf: today });
}

async function handlePOST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  const { ids } = await req.json();
  if (!Array.isArray(ids) || ids.length === 0) {
    return NextResponse.json({ ok: false, error: 'Choose at least one account.' }, { status: 400 });
  }
  const { count } = await db.customerCredit.updateMany({
    where: { id: { in: ids.map(String) }, interestRule: 'RESTART' },
    data: { interestRule: 'CONTINUOUS' },
  });
  await writeAuditLog({
    userId: user.id,
    action: 'UDHARI_INTEREST_RULE_CHANGED',
    entity: 'CustomerCredit',
    entityId: `count:${count}`,
    after: { ids, rule: 'CONTINUOUS' },
  });
  return NextResponse.json({ ok: true, count });
}

export const POST = guard('ACCOUNTS_WRITE', handlePOST, { once: true });
