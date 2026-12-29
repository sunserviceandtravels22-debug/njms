// Implements: FR-PLT-05 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §10
// The activity log on a throwaway database. Synthetic data only.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const enabled = process.env.NJMS_TEST_DB === '1' && /@(127\.0\.0\.1|localhost)[:/]/.test(process.env.DATABASE_URL ?? '');

const who = vi.hoisted(() => ({ user: null as any }));
vi.mock('@/server/auth', async (orig) => ({ ...(await orig<any>()), getSessionUser: async () => who.user }));

describe.skipIf(!enabled)('activity log', () => {
  let db: typeof import('@/server/db').db;
  let owner: any;

  const read = async (query: string) => {
    const { GET } = await import('@/app/api/v1/audit-log/route');
    return (await (GET as any)(new NextRequest(`http://localhost/x?${query}`), {})).json();
  };
  const write = async (action: string, entity: string, entityId: string, after: object, reason?: string) => {
    const { writeAuditLog } = await import('@/server/audit');
    await writeAuditLog({ userId: owner.id, action, entity, entityId, after, reason });
  };
  const verify = async () => (await import('@/server/jobs/auditIntegrityCheck')).runAuditIntegrityCheck();

  beforeAll(async () => {
    ({ db } = await import('@/server/db'));
    owner = await db.user.create({ data: { name: 'Asha Test', username: `a_${Date.now()}`, passwordHash: 'x', role: 'OWNER' } });
    who.user = owner;
    await db.activityLog.deleteMany();
    await write('CREATE_INVENTORY_ITEM', 'InventoryItem', 'item-1', { tagNo: 'NJ-000042', name: 'Gold ring', costPaise: 500000 });
    await write('CASH_ENTRY_REVERSED', 'Payment', 'pay-1', { amount: 250, party: 'Tea shop' }, 'typed twice');
    await write('UPDATE_SETTING', 'Setting', 'day.lockOnClose', { value: true });
  });

  it('searches names, figures, reasons and people, and filters by area', async () => {
    for (const q of ['NJ-000042', 'tea shop', 'typed twice']) {
      expect((await read(`search=${encodeURIComponent(q)}`)).data).toHaveLength(1);
    }
    expect((await read('search=asha')).data).toHaveLength(3);
    expect((await read('area=Stock')).data.map((e: any) => e.area)).toEqual(['Stock']);
    expect((await read('area=Settings')).data).toHaveLength(1);
    expect((await read('important=1')).data).toHaveLength(2);
    expect((await read('record=pay-1')).data[0].did).toBe('reversed a cash entry');
  });

  it('pages over everything and keeps cost from a manager', async () => {
    const second = await read('limit=2&page=2');
    expect([second.pagination.total, second.pagination.totalPages, second.data.length]).toEqual([3, 2, 1]);
    who.user = { ...owner, role: 'MANAGER' };
    const row = (await read('record=item-1')).data[0];
    expect(row.changes.map((c: any) => c.label)).not.toContain('Cost Paise');
    expect((await read('search=500000')).data.length).toBeLessThanOrEqual(1);
    who.user = owner;
  });

  it('passes its own check until a figure is changed behind its back', async () => {
    expect((await verify()).valid).toBe(true);
    const row = await db.activityLog.findFirstOrThrow({ where: { entityId: 'pay-1' } });
    await db.$executeRaw`UPDATE ActivityLog SET \`after\` = ${JSON.stringify({ amount: 25, party: 'Tea shop' })} WHERE id = ${row.id}`;
    const result = await verify();
    expect(result.valid).toBe(false);
  });
});
