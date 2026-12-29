// Implements: FR-INV-14 | Screen: S-224 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §8
// The trays, what is in each, and today's weighing.
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { todayInIndia } from '@/domain/dates';
import { expectedMg, judge, likelyMissing } from '@/domain/inventory/tray';
import { guard } from '@/server/guard';
import { hasCapability } from '@/server/permissions';
import { writeAuditLog } from '@/server/audit';
import { categoriesOf, tolerances, trayState } from '@/server/services/trays';

export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  const [{ trays, defs, inTray, loose }, tol, counts, categories] = await Promise.all([
    trayState(),
    tolerances(),
    db.trayCount.findMany({ orderBy: { createdAt: 'desc' }, take: 300, include: { tray: { select: { name: true, metal: true } } } }),
    db.inventoryItem.findMany({ distinct: ['category'], select: { category: true }, orderBy: { category: 'asc' } }),
  ]);
  const today = todayInIndia();
  const latestToday = (trayId: string) => counts.find((c) => c.trayId === trayId && c.businessDate.toISOString().slice(0, 10) === today);
  const piece = (i: (typeof loose)[number]) => ({ id: i.id, tagNo: i.tagNo, name: i.name, grossMg: i.grossWeightMg, memo: i.ownership === 'MEMO_IN' });

  return NextResponse.json({
    ok: true,
    data: {
      trays: trays.map((t) => {
        const def = defs.find((d) => d.id === t.id)!;
        const items = inTray.get(t.id)!;
        const count = latestToday(t.id);
        const tolerance = tol[t.metal as 'GOLD' | 'SILVER'];
        const result = count ? judge(count.scaleMg, count.expectedMg, tolerance) : null;
        return {
          id: t.id,
          name: t.name,
          metal: t.metal,
          categories: categoriesOf(t.categories),
          purityPpt: t.purityPpt,
          tareMg: t.tareMg,
          expectedMg: expectedMg(def, items),
          items: items.map(piece),
          count: count
            ? { id: count.id, scaleMg: count.scaleMg, expectedMg: count.expectedMg, status: count.status, reason: count.reason, ...result! }
            : null,
          suspects: count && result ? likelyMissing(items, result.differenceMg, tolerance).map((i) => i.id) : [],
        };
      }),
      loose: loose.map(piece),
      categories: categories.map((c) => c.category),
      history: counts.slice(0, 60).map((c) => ({
        id: c.id,
        tray: c.tray.name,
        date: c.businessDate.toISOString().slice(0, 10),
        differenceMg: c.scaleMg - c.expectedMg,
        status: c.status,
        reason: c.reason,
      })),
      canManage: hasCapability(user.role, 'STOCK_WRITE'),
      canMarkMissing: hasCapability(user.role, 'STOCK_DELETE'),
    },
  });
}

/** Create or change a tray. */
async function handlePOST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  const body = await req.json();

  if (body.remove) {
    await db.tray.update({ where: { id: String(body.remove) }, data: { active: false } });
    await writeAuditLog({ userId: user.id, action: 'TRAY_REMOVED', entity: 'Tray', entityId: String(body.remove) });
    return NextResponse.json({ ok: true });
  }

  const name = String(body.name ?? '').trim();
  const categories = (Array.isArray(body.categories) ? body.categories : []).map((c: unknown) => String(c).trim()).filter(Boolean);
  const tareGrams = Number(body.tareGrams || 0);
  if (!name) return NextResponse.json({ ok: false, error: 'Name the tray' }, { status: 400 });
  if (!categories.length) return NextResponse.json({ ok: false, error: 'Choose what is kept in it' }, { status: 400 });
  if (!Number.isFinite(tareGrams) || tareGrams < 0) return NextResponse.json({ ok: false, error: 'Check the empty tray weight' }, { status: 400 });
  const data = {
    name: name.slice(0, 60),
    metal: body.metal === 'SILVER' ? ('SILVER' as const) : ('GOLD' as const),
    categories: JSON.stringify(categories),
    purityPpt: body.purityPpt ? Number(body.purityPpt) : null,
    tareMg: Math.round(tareGrams * 1000),
  };
  const tray = body.id ? await db.tray.update({ where: { id: String(body.id) }, data }) : await db.tray.create({ data });
  await writeAuditLog({ userId: user.id, action: body.id ? 'TRAY_CHANGED' : 'TRAY_ADDED', entity: 'Tray', entityId: tray.id, after: { name, categories, tareGrams } });
  return NextResponse.json({ ok: true, data: { id: tray.id } });
}

export const POST = guard('STOCK_WRITE', handlePOST);
