// Implements: FR-HOM-02 | Screen: S-02 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §4
// One tab of the dashboard at a time. Money needs a manager; business figures need cost access.
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { canSeeCost, hasCapability } from '@/server/permissions';
import { businessFigures, moneyFigures, todayFigures } from '@/server/services/dashboard';

export const dynamic = 'force-dynamic';

const json = (data: unknown) =>
  new NextResponse(JSON.stringify({ ok: true, data }, (_, v) => (typeof v === 'bigint' ? v.toString() : v)), {
    headers: { 'Content-Type': 'application/json' },
  });

export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  const tab = req.nextUrl.searchParams.get('tab') ?? 'today';
  const seesCost = canSeeCost(user.role);
  const seesMoney = hasCapability(user.role, 'FINANCE_VIEW');
  try {
    if (tab === 'money') {
      if (!seesMoney) return NextResponse.json({ ok: false, error: 'Ask a manager' }, { status: 403 });
      return json(await moneyFigures());
    }
    if (tab === 'business') {
      if (!seesCost) return NextResponse.json({ ok: false, error: 'For the owner only' }, { status: 403 });
      return json(await businessFigures());
    }
    return json({ ...(await todayFigures(seesCost)), seesMoney, seesCost });
  } catch (error) {
    console.error('Dashboard error:', error);
    return NextResponse.json({ ok: false, error: 'Could not load the dashboard' }, { status: 500 });
  }
}
