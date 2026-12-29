// Implements: FR-REP-01 | Screen: S-80 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §10
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { hasCapability } from '@/server/permissions';
import { REPORTS } from '@/server/reports';
import { totalsOf } from '@/domain/reports/summary';

export const dynamic = 'force-dynamic';

const COST_REPORTS = ['profit-loss', 'trial-balance', 'turnover'];

export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  const search = req.nextUrl.searchParams;
  const id = search.get('report');
  const allowed = REPORTS.filter((r) => !COST_REPORTS.includes(r.id) || hasCapability(user.role, 'REPORTS_PROFIT_COST'));
  if (!id) {
    return NextResponse.json({ ok: true, data: allowed.map((r) => ({ id: r.id, title: r.title, group: r.group, dated: r.dated })) });
  }
  const report = allowed.find((r) => r.id === id);
  if (!report) return NextResponse.json({ ok: false, error: 'Report not available' }, { status: 404 });

  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const from = new Date(search.get('from') || `${today.slice(0, 7)}-01`);
  const to = new Date(search.get('to') || today);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
    return NextResponse.json({ ok: false, error: 'Choose valid dates' }, { status: 400 });
  }

  try {
    const result = await report.run({ from, to });
    return NextResponse.json({ ok: true, data: { ...result, title: report.title, totals: totalsOf(result.columns, result.rows) } });
  } catch (error: any) {
    console.error('Report failed:', id, error);
    return NextResponse.json({ ok: false, error: 'The report could not be prepared' }, { status: 500 });
  }
}
