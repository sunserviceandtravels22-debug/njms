// Implements: FR-SET-01 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §3
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const enabled = process.env.NJMS_TEST_DB === '1' && /@(127\.0\.0\.1|localhost)[:/]/.test(process.env.DATABASE_URL ?? '');

const who = vi.hoisted(() => ({ user: null as any }));
vi.mock('@/server/auth', async (orig) => ({ ...(await orig<any>()), getSessionUser: async () => who.user }));

describe.skipIf(!enabled)('saving settings', () => {
  let db: typeof import('@/server/db').db;
  let owner: any;

  const save = async (section: string, values: Record<string, unknown>) => {
    const { PUT } = await import('@/app/api/v1/settings/route');
    const request = new NextRequest('http://localhost/x', { method: 'PUT', body: JSON.stringify({ section, values }) });
    const res = await (PUT as any)(request, {});
    return { status: res.status as number, json: await res.json() };
  };
  const value = async (key: string) => (await db.setting.findUnique({ where: { key } }))?.value;

  beforeAll(async () => {
    ({ db } = await import('@/server/db'));
    owner = await db.user.create({ data: { name: 'Owner', username: `set_${Date.now()}`, passwordHash: 'x', role: 'OWNER' } });
  });

  it('saves a whole section or nothing', async () => {
    who.user = owner;
    await db.setting.deleteMany({ where: { key: { in: ['shop.name', 'shop.gstin'] } } });
    const bad = await save('shop', { name: 'Test Shop', gstin: 'nonsense' });
    expect([bad.status, Object.keys(bad.json.fields)]).toEqual([400, ['gstin']]);
    expect(await value('shop.name')).toBeUndefined();
    expect((await save('shop', { name: 'Test Shop', gstin: '' })).json.ok).toBe(true);
    expect(await value('shop.name')).toBe('Test Shop');
  });

  it('refuses a manager, and cannot reach anything that is not a listed setting', async () => {
    who.user = { ...owner, role: 'MANAGER' };
    expect((await save('shop', { name: 'X' })).status).toBe(403);
    who.user = owner;
    expect((await save('accounting', { periodLocks: {} })).status).toBe(400);
  });
});
