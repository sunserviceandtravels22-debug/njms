// Implements: FR-INV-08 | Doc: docs/plans/2026-12-30-part10d-stock-places.md §4, §8, §10
// Places, moves, counting and weighing on a throwaway database. Made-up records only.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const enabled = process.env.NJMS_TEST_DB === '1' && /@(127\.0\.0\.1|localhost)[:/]/.test(process.env.DATABASE_URL ?? '');

const who = vi.hoisted(() => ({ user: null as any }));
vi.mock('@/server/auth', async (orig) => ({ ...(await orig<any>()), getSessionUser: async () => who.user }));

const call = async (handler: any, body?: unknown, params?: Record<string, string>, method = 'POST', query = '') => {
  const request = new NextRequest(
    `http://localhost/x${query}`,
    body === undefined ? undefined : { method, body: JSON.stringify(body), headers: { 'Idempotency-Key': crypto.randomUUID() } },
  );
  const res = await handler(request, { params });
  return { status: res.status as number, ...(await res.json()) };
};

describe.skipIf(!enabled)('places and dabbas', () => {
  let db: typeof import('@/server/db').db;
  const ids: Record<string, string> = {};
  let tags: string[] = [];

  const make = async (body: Record<string, unknown>) => {
    const r = await call((await import('@/app/api/v1/places/route')).POST, body);
    expect(r.ok, r.error).toBe(true);
    return r.data as { id: string; code: string }[];
  };
  const move = async (body: Record<string, unknown>) => call((await import('@/app/api/v1/places/move/route')).POST, body);
  const item = (tagNo: string) => db.inventoryItem.findUniqueOrThrow({ where: { tagNo } });

  beforeAll(async () => {
    ({ db } = await import('@/server/db'));
    who.user = await db.user.create({ data: { name: 'Owner', username: `p_${Date.now()}`, passwordHash: 'x', role: 'OWNER' } });

    const [vault] = await make({ kind: 'TIJORI' });
    const drawers = await make({ kind: 'DARAJ', parentId: vault.id, count: 2 });
    const [dabba] = await make({ kind: 'DABBA', parentId: drawers[0].id, emptyWeightGrams: 80, holdsMetal: 'SILVER', purpose: 'STOCK' });
    Object.assign(ids, { vault: vault.id, d1: drawers[0].id, d2: drawers[1].id, dabba: dabba.id });
    expect(drawers.map((d) => d.code)).toEqual([`${vault.code}-D1`, `${vault.code}-D2`]);
    expect(dabba.code).toMatch(/^D-\d{3}$/);

    const { POST } = await import('@/app/api/v1/inventory/bulk-ingestion/route');
    const added = await call(POST, {
      source: 'OPENING',
      placeId: dabba.id,
      items: [10, 20].map((g) => ({ name: 'Payal', category: 'Payal', metal: 'SILVER', purityPpt: 925, grossGrams: g, costRupees: 100 })),
    });
    expect(added.ok, added.error).toBe(true);
    tags = (await db.inventoryItem.findMany({ where: { placeId: dabba.id }, orderBy: { grossWeightMg: 'asc' } })).map((i) => i.tagNo);
  });

  it('records the place at intake and moves a whole dabba by one scan', async () => {
    expect(tags).toHaveLength(2);
    const code = (await db.storageLocation.findUniqueOrThrow({ where: { id: ids.dabba } })).code!;
    expect((await move({ toId: ids.d2, code })).ok).toBe(true);
    const find = await call((await import('@/app/api/v1/places/find/route')).GET, undefined, undefined, 'GET', `?q=${tags[0]}`);
    expect(find.data[0].text).toContain('Daraj 2 › Dabba');
    expect((await item(tags[0])).placeId).toBe(ids.dabba);
  });

  it('refuses a box inside itself and asks before mixing metals', async () => {
    const [pudiya] = await make({ kind: 'PUDIYA', parentId: ids.dabba });
    expect((await move({ toId: pudiya.id, code: (await db.storageLocation.findUniqueOrThrow({ where: { id: ids.dabba } })).code })).status).toBe(409);

    const gold = await db.inventoryItem.create({
      data: { tagNo: `G-${Date.now()}`, sku: 'G', name: 'Ring', metal: 'GOLD', category: 'Ring', grossWeightMg: 3000, netWeightMg: 3000, createdById: who.user.id },
    });
    expect((await move({ toId: ids.dabba, itemIds: [gold.id] })).code).toBe('WRONG_KIND');
    expect((await move({ toId: ids.dabba, itemIds: [gold.id], reason: 'kept together' })).ok).toBe(true);
    await db.inventoryItem.delete({ where: { id: gold.id } });
  });

  it('counts a place: found, not seen, belongs elsewhere and unknown', async () => {
    await move({ toId: ids.d1, itemIds: [(await item(tags[1])).id] });
    const r = await call((await import('@/app/api/v1/places/count/route')).POST, { placeId: ids.dabba, codes: [tags[1], 'NOPE-1'] });
    expect(r.data.missing.map((i: any) => i.tagNo)).toEqual([tags[0]]);
    expect(r.data.elsewhere.map((i: any) => i.tagNo)).toEqual([tags[1]]);
    expect(r.data.unknown).toEqual(['NOPE-1']);
    await move({ toId: ids.dabba, itemIds: [(await item(tags[1])).id] });
  });

  it('weighs a closed dabba against its contents and names the piece that would explain a gap', async () => {
    const detail = (await import('@/app/api/v1/places/[id]/route'));
    expect((await call(detail.GET, undefined, { id: ids.dabba })).data.shouldWeighGrams).toBe(110);
    expect((await call(detail.PATCH, { action: 'weigh', grams: 110 }, { id: ids.dabba }, 'PATCH')).message).toBe('Weight matches');
    const short = await call(detail.PATCH, { action: 'weigh', grams: 100 }, { id: ids.dabba }, 'PATCH');
    expect(short.message).toContain(tags[0]);

    const { trayState } = await import('@/server/services/trays');
    const state = await trayState(db);
    const tray = state.trays.find((t) => t.placeId === ids.dabba)!;
    expect(state.inTray.get(tray.id)!.map((i) => i.tagNo).sort()).toEqual([...tags].sort());
  });

  it('will not retire a place that still holds something, and keeps girvi out of a stock dabba', async () => {
    const detail = (await import('@/app/api/v1/places/[id]/route'));
    expect((await call(detail.PATCH, { action: 'retire' }, { id: ids.dabba }, 'PATCH')).status).toBe(409);
    const customer = await db.customer.create({ data: { name: 'Place Test', phone: '9000000014', city: 'Test', relationType: 'FATHER', createdById: who.user.id } });
    const made = await call((await import('@/app/api/v1/girvi/route')).POST, {
      customerId: customer.id,
      principalRupees: 500,
      interestRatePerMonthPct: 2,
      aboveRoomReason: 'test',
      items: [{ ornamentType: 'Kada', metal: 'SILVER', purity: '925', grossWeightGrams: 50 }],
    });
    expect(made.ok, made.error).toBe(true);
    const packet = await db.girviItem.findFirstOrThrow({ where: { girviLoanId: made.data.id } });
    expect((await move({ toId: ids.dabba, girviItemIds: [packet.id] })).error).toContain('shop stock');
    expect((await move({ toId: ids.d2, girviItemIds: [packet.id] })).ok).toBe(true);
    expect((await db.girviItem.findUniqueOrThrow({ where: { id: packet.id } })).locationId).toBe(ids.d2);
  });
});
