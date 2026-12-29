// Implements: FR-SAL-09 | Screen: S-33 | Doc: docs/plans/2026-12-29-part7-sales-history.md §5
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { readBills, salesBreakdown, salesTotals } from '@/server/services/salesView';

export const dynamic = 'force-dynamic';

const PAGE = 50;

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const q = new URL(req.url).searchParams;
    const page = Math.max(1, Number(q.get('page')) || 1);
    const bills = await readBills(Object.fromEntries(q), user.role);

    let breakdown = null;
    if (q.get('summary') === '1') {
      const parts = salesBreakdown(bills);
      const staff = await db.user.findMany({ where: { id: { in: parts.byStaff.map((s) => s.name) } }, select: { id: true, name: true } });
      breakdown = { ...parts, byStaff: parts.byStaff.map((s) => ({ ...s, name: staff.find((u) => u.id === s.name)?.name ?? 'Unknown' })) };
    }

    return NextResponse.json({
      ok: true,
      data: bills.slice((page - 1) * PAGE, page * PAGE),
      totals: salesTotals(bills, user.role),
      pagination: { page, totalPages: Math.max(1, Math.ceil(bills.length / PAGE)), total: bills.length },
      breakdown,
    });
  } catch (error) {
    console.error('Fetch sales error:', error);
    return NextResponse.json({ ok: false, error: 'Failed to fetch sales' }, { status: 500 });
  }
}
