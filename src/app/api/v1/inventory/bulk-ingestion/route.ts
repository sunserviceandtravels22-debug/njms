// Implements: FR-INV-02 | Screen: S-22 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §7
// Many pieces at once: all of them go in, or none and each wrong row is named.
import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { checkPiece, repeatedHuids, sourceByKey, type Piece, type PieceDraft, type SourceKey } from '@/domain/inventory/intake';
import { guard } from '@/server/guard';
import { writeLog } from '@/server/services/activityLog';
import { takeIntoStock } from '@/server/services/stockIntake';
import { costRequired } from '@/server/services/stockRules';

export const dynamic = 'force-dynamic';

const LIMIT = 500;

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const rows: PieceDraft[] = Array.isArray(body.items) ? body.items : [];
    if (!rows.length) return NextResponse.json({ ok: false, error: 'Add at least one piece' }, { status: 400 });
    if (rows.length > LIMIT) return NextResponse.json({ ok: false, error: `At most ${LIMIT} rows at a time` }, { status: 400 });
    const source = sourceByKey(String(body.source ?? ''));
    if (!source) return NextResponse.json({ ok: false, error: 'Choose where the stock came from' }, { status: 400 });

    const pieces: Piece[] = [];
    const errors: { row: number; error: string }[] = [];
    rows.forEach((row, i) => {
      const result = checkPiece(row);
      if ('error' in result) errors.push({ row: i, error: result.error });
      else pieces.push(result.piece);
    });
    for (const i of repeatedHuids(rows)) errors.push({ row: i, error: 'This HUID is already on another row' });
    if (await costRequired()) {
      rows.forEach((row, i) => {
        if (!(Number(row.costRupees) > 0)) errors.push({ row: i, error: 'Enter the cost (required in Settings)' });
      });
    }

    const huids = pieces.map((p) => p.huid).filter((h): h is string => Boolean(h));
    if (huids.length) {
      const held = await db.inventoryItem.findMany({ where: { huid: { in: huids }, status: 'IN_STOCK' }, select: { huid: true, tagNo: true } });
      rows.forEach((row, i) => {
        const match = held.find((h) => h.huid === row.huid?.trim().toUpperCase());
        if (match) errors.push({ row: i, error: `HUID already in stock on ${match.tagNo}` });
      });
    }
    if (errors.length) {
      return NextResponse.json({ ok: false, error: `${errors.length} row(s) need correcting. Nothing was added.`, rowErrors: errors }, { status: 400 });
    }

    const batchId = `ADD-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const items = await db.$transaction(
      async (tx) => {
        const made = await takeIntoStock(tx, { pieces, source: source.key as SourceKey, mode: body.mode, userId: user.id, refType: 'BULK_ENTRY', batchId, placeId: body.placeId });
        await writeLog({
          tx,
          userId: user.id,
          module: 'INVENTORY',
          entityType: 'STOCK_BATCH',
          entityId: batchId,
          action: 'STOCK_ADDED_MANY',
          after: { pieces: made.length, source: source.label, firstTag: made[0].tagNo, lastTag: made[made.length - 1].tagNo },
        });
        return made;
      },
      { timeout: 60_000 },
    );

    return NextResponse.json({
      ok: true,
      message: `Added ${items.length} to stock`,
      data: { batchId, count: items.length, items: items.map((i) => ({ id: i.id, tagNo: i.tagNo, name: i.name })) },
    });
  } catch (error: any) {
    console.error('Bulk stock entry error:', error);
    return NextResponse.json({ ok: false, error: 'Could not add the stock. Nothing was added.' }, { status: 500 });
  }
}

export const POST = guard('STOCK_WRITE', handlePOST, { once: true });
