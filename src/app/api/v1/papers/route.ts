// Implements: FR-DOC-01 | Screen: S-95 | Doc: docs/plans/2026-12-30-part10b-documents-and-counter-steps.md §2
// The register of papers, and getting the paper of a record.
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { guard } from '@/server/guard';
import { paperFor, PaperError } from '@/server/services/papers';
import type { PaperDoc, PaperType } from '@/domain/papers/paper';
import { shopRulesFrom } from '@/domain/settings/shopRules';

export const dynamic = 'force-dynamic';

const PAGE = 50;

export async function GET(req: NextRequest) {
  if (!(await getSessionUser())) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  const q = req.nextUrl.searchParams;
  const search = q.get('search')?.trim() ?? '';
  const page = Math.max(1, Number(q.get('page')) || 1);
  const where = {
    ...(q.get('type') ? { type: q.get('type')! } : {}),
    ...(q.get('customerId') ? { customerId: q.get('customerId')! } : {}),
    ...(search ? { OR: [{ number: { contains: search } }, { content: { contains: search } }] } : {}),
  };
  const [rows, total] = await Promise.all([
    db.paper.findMany({ where, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], skip: (page - 1) * PAGE, take: PAGE }),
    db.paper.count({ where }),
  ]);
  return NextResponse.json({
    ok: true,
    data: rows.map((r) => {
      const doc = JSON.parse(r.content) as PaperDoc;
      return {
        id: r.id,
        type: r.type,
        number: r.number,
        date: r.date.toISOString().slice(0, 10),
        title: doc.title,
        party: doc.customer.party[0]?.[1] ?? '',
        prints: r.prints,
        cancelled: Boolean(r.cancelledAt),
      };
    }),
    pagination: { page, total, totalPages: Math.max(1, Math.ceil(total / PAGE)) },
  });
}

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    const body = await req.json();
    const row = body.id ? await db.paper.findUnique({ where: { id: String(body.id) } }) : await paperFor(String(body.type) as PaperType, String(body.recordId || ''), user.id);
    if (!row) return NextResponse.json({ ok: false, error: 'Paper not found' }, { status: 404 });
    const rules = shopRulesFrom({ 'shop.rules': (await db.setting.findUnique({ where: { key: 'shop.rules' } }))?.value });
    const phone = row.customerId ? (await db.customer.findUnique({ where: { id: row.customerId }, select: { phone: true } }))?.phone : null;
    return NextResponse.json({
      ok: true,
      data: { id: row.id, prints: row.prints, cancelled: Boolean(row.cancelledAt), doc: JSON.parse(row.content), language: rules.paperLanguage, phone },
    });
  } catch (error: any) {
    if (error instanceof PaperError) return NextResponse.json({ ok: false, error: error.message }, { status: error.status });
    console.error('Paper error:', error);
    return NextResponse.json({ ok: false, error: 'Could not make this paper' }, { status: 500 });
  }
}

export const POST = guard('OWN_WORK', handlePOST);
