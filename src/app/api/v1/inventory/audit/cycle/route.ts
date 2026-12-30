import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/server/db';
import { getSessionUser } from '@/server/auth';
import { writeLog } from '@/server/services/activityLog';
import { guard } from '@/server/guard';
import { placeTree } from '@/server/services/places';
import { within } from '@/domain/places/places';

export const dynamic = 'force-dynamic';

const inPlace = async (locationId: string | null | undefined) =>
  locationId ? { placeId: { in: within(await placeTree(db), locationId) } } : {};

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const audits = await db.stockCycleAudit.findMany({
      orderBy: { createdAt: 'desc' },
      take: 20,
      include: {
        lines: { take: 50 },
      },
    });

    return NextResponse.json({ ok: true, data: audits });
  } catch (error: any) {
    console.error('List Stock Audits Error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to list stock cycle audits' },
      { status: 500 }
    );
  }
}

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { action = 'START', auditId, auditType = 'CYCLE_COUNT', trayId, locationId, barcode, weightRecordedMg } = body;

    // 1. Start Audit
    if (action === 'START') {
      const year = new Date().getFullYear();
      const count = await db.stockCycleAudit.count();
      const auditNo = `AUD-${year}-${String(count + 1).padStart(4, '0')}`;

      // Counting one place expects only what is recorded in it
      const expectedCount = await db.inventoryItem.count({ where: { status: 'IN_STOCK', ...(await inPlace(locationId)) } });

      const audit = await db.stockCycleAudit.create({
        data: {
          auditNo,
          auditType,
          trayId: trayId || null,
          locationId: locationId || null,
          status: 'IN_PROGRESS',
          expectedTags: expectedCount,
          conductedById: user.id,
        },
      });

      return NextResponse.json({
        ok: true,
        message: `Stock Cycle Audit ${auditNo} initiated`,
        data: audit,
      });
    }

    // 2. Scan Tag
    if (action === 'SCAN_TAG') {
      if (!auditId || !barcode) {
        return NextResponse.json(
          { ok: false, error: 'auditId and barcode are required for scanning' },
          { status: 400 }
        );
      }

      const audit = await db.stockCycleAudit.findUnique({
        where: { id: auditId },
      });
      if (!audit) return NextResponse.json({ ok: false, error: 'Audit session not found' }, { status: 404 });
      if (audit.status === 'COMPLETED') {
        return NextResponse.json({ ok: false, error: 'Cannot scan into a completed audit' }, { status: 400 });
      }

      if (await db.stockCycleLine.findFirst({ where: { auditId, barcode } })) {
        return NextResponse.json({ ok: true, duplicate: true, message: 'Already counted' });
      }

      // Check if tag exists in system
      const item = await db.inventoryItem.findFirst({
        where: {
          OR: [{ sku: barcode }, { tagNo: barcode }],
        },
      });

      const isVerified = Boolean(item && item.status === 'IN_STOCK');
      const lineStatus = isVerified ? 'VERIFIED' : 'UNEXPECTED';

      const line = await db.stockCycleLine.create({
        data: {
          auditId,
          inventoryItemId: item?.id || null,
          barcode,
          status: lineStatus,
          weightRecordedMg: weightRecordedMg || item?.grossWeightMg || null,
        },
      });

      await db.stockCycleAudit.update({
        where: { id: auditId },
        data: {
          scannedTags: audit.scannedTags + 1,
          unexpectedTags: isVerified ? audit.unexpectedTags : audit.unexpectedTags + 1,
        },
      });

      return NextResponse.json({
        ok: true,
        message: isVerified ? 'Tag verified in stock' : 'Warning: Unexpected tag not in active inventory',
        data: line,
      });
    }

    // 3. Complete Audit
    if (action === 'COMPLETE') {
      if (!auditId) {
        return NextResponse.json({ ok: false, error: 'auditId is required' }, { status: 400 });
      }

      const audit = await db.stockCycleAudit.findUnique({
        where: { id: auditId },
      });
      if (!audit) return NextResponse.json({ ok: false, error: 'Audit not found' }, { status: 404 });

      const counted = await db.stockCycleLine.findMany({ where: { auditId, status: 'VERIFIED' }, select: { inventoryItemId: true } });
      const notSeen = await db.inventoryItem.findMany({
        where: { status: 'IN_STOCK', id: { notIn: counted.map((c) => c.inventoryItemId!).filter(Boolean) }, ...(await inPlace(audit.locationId)) },
        select: { id: true, tagNo: true, name: true, netWeightMg: true },
        orderBy: { tagNo: 'asc' },
      });
      const missing = notSeen.length;

      const completed = await db.stockCycleAudit.update({
        where: { id: auditId },
        data: {
          status: missing === 0 ? 'COMPLETED' : 'VARIANCE_APPROVED',
          missingTags: missing,
          completedAt: new Date(),
          approvedById: user.id,
        },
      });

      return NextResponse.json({
        ok: true,
        message: `Audit ${completed.auditNo} finalized. Missing: ${missing}, Unexpected: ${completed.unexpectedTags}`,
        data: completed,
        missingItems: notSeen,
      });
    }

    return NextResponse.json({ ok: false, error: `Invalid action: ${action}` }, { status: 400 });
  } catch (error: any) {
    console.error('Stock Audit Action Error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to process stock audit' },
      { status: 500 }
    );
  }
}

export const POST = guard('STOCK_WRITE', handlePOST);
