// Implements: FR-PLT-05 | Screen: S-81 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §10
// The activity log, searched over everything, as sentences. Nothing here can change or delete it.
import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { AREA_WORDS, areaOf, changesOf, COST_WORDS, didWhat, IMPORTANT_WORDS, isImportant, linkFor, subjectOf, type Area } from '@/domain/audit/describe';
import { canSeeCost } from '@/server/permissions';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

/** The same words that name an area, as a condition the database can apply. */
function areaCondition(area: Area) {
  const index = AREA_WORDS.findIndex(([name]) => name === area);
  if (index < 0) return null;
  const text = Prisma.sql`UPPER(CONCAT(action, ' ', entityType))`;
  const pattern = (words: RegExp) => words.source.replace(/\\b/g, '');
  // In this area, and not already claimed by an earlier one
  const earlier = AREA_WORDS.slice(0, index).map(([, words]) => Prisma.sql`${text} NOT REGEXP ${pattern(words)}`);
  return Prisma.join([Prisma.sql`${text} REGEXP ${pattern(AREA_WORDS[index][1])}`, ...earlier], ' AND ');
}

async function handleGET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    const q = req.nextUrl.searchParams;
    const seesCost = canSeeCost(user.role);
    const page = Math.max(1, Number(q.get('page')) || 1);
    const limit = Math.min(500, Math.max(1, Number(q.get('limit')) || 50));
    const search = (q.get('search') || '').trim().slice(0, 100);

    const users = await db.user.findMany({ select: { id: true, name: true, role: true } });
    const conditions: Prisma.Sql[] = [Prisma.sql`1 = 1`];
    const from = q.get('from');
    const to = q.get('to');
    // Days are India's days; entries are stored in UTC
    if (from) conditions.push(Prisma.sql`at >= ${new Date(`${from}T00:00:00+05:30`)}`);
    if (to) conditions.push(Prisma.sql`at <= ${new Date(`${to}T23:59:59.999+05:30`)}`);
    if (q.get('user')) conditions.push(Prisma.sql`userId = ${q.get('user')}`);
    if (q.get('record')) conditions.push(Prisma.sql`entityId = ${q.get('record')}`);
    const area = q.get('area') as Area | null;
    const inArea = area ? areaCondition(area) : null;
    if (inArea) conditions.push(inArea);
    if (q.get('important') === '1') {
      conditions.push(Prisma.sql`(severity <> 'INFO' OR UPPER(action) REGEXP ${IMPORTANT_WORDS.source})`);
    }
    if (search) {
      const like = `%${search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      const people = users.filter((u) => u.name.toLowerCase().includes(search.toLowerCase())).map((u) => u.id);
      const parts = [
        Prisma.sql`action LIKE ${like.replace(/ /g, '_')}`,
        Prisma.sql`entityId LIKE ${like}`,
        Prisma.sql`reasonText LIKE ${like}`,
        ...(people.length ? [Prisma.sql`userId IN (${Prisma.join(people)})`] : []),
        // Cost is not searchable by those who may not see it
        ...(seesCost || !COST_WORDS.test(search) ? [Prisma.sql`CAST(\`after\` AS CHAR) LIKE ${like}`, Prisma.sql`CAST(\`before\` AS CHAR) LIKE ${like}`] : []),
      ];
      conditions.push(Prisma.sql`(${Prisma.join(parts, ' OR ')})`);
    }
    const where = Prisma.join(conditions, ' AND ');

    const [ids, count] = await Promise.all([
      db.$queryRaw<{ id: bigint }[]>(Prisma.sql`SELECT id FROM ActivityLog WHERE ${where} ORDER BY id DESC LIMIT ${limit} OFFSET ${(page - 1) * limit}`),
      db.$queryRaw<{ n: bigint }[]>(Prisma.sql`SELECT COUNT(*) AS n FROM ActivityLog WHERE ${where}`),
    ]);
    const rows = await db.activityLog.findMany({ where: { id: { in: ids.map((r) => r.id) } }, orderBy: { id: 'desc' } });
    const person = new Map(users.map((u) => [u.id, u.name]));
    const total = Number(count[0]?.n ?? 0);

    return NextResponse.json({
      ok: true,
      data: rows.map((l) => ({
        id: l.id.toString(),
        at: l.at.toISOString(),
        by: l.userId ? person.get(l.userId) ?? 'Someone' : 'The system',
        did: didWhat(l.action),
        subject: subjectOf(l.after, l.before),
        area: areaOf(l.action, l.entityType),
        important: isImportant(l.action, l.severity),
        reason: l.reasonText ?? '',
        changes: changesOf(l.before, l.after, seesCost),
        link: linkFor(l.entityType, l.entityId, l.after),
        recordId: l.entityId,
        // Entries made before protection began carry no fingerprint
        protected: !l.legacy,
      })),
      users: users.map((u) => ({ id: u.id, name: u.name })),
      areas: AREA_WORDS.map(([name]) => name),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (error) {
    console.error('Audit log error:', error);
    return NextResponse.json({ ok: false, error: 'Could not read the log' }, { status: 500 });
  }
}

// No DELETE: the log is append-only.
export const GET = guard('VIEW_ACTIVITY_LOG', handleGET);
