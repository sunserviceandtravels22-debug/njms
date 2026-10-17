import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import JSZip from 'jszip';
import crypto from 'crypto';
import { generateMasterAuditWorkbook } from '@/server/export/excelService';
import { getPureMetalBalance } from '@/server/analytics/pureMetalBalanceService';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    // Role check: Only OWNER or MANAGER can export complete EOD Master Archive
    if (user.role !== 'OWNER' && user.role !== 'MANAGER') {
      return NextResponse.json(
        { ok: false, error: 'Access denied. Master EOD Archive requires Manager/Owner clearance.' },
        { status: 403 }
      );
    }

    const zip = new JSZip();
    const dateStr = new Date().toISOString().slice(0, 10);

    // 1. Fetch live domain data
    const [sales, inventory, girvi, credits, metalBalance] = await Promise.all([
      db.sale.findMany({ include: { customer: true }, orderBy: { date: 'desc' }, take: 1000 }),
      db.inventoryItem.findMany({ orderBy: { createdAt: 'desc' }, take: 2000 }),
      db.girviLoan.findMany({ include: { customer: true }, orderBy: { createdAt: 'desc' }, take: 1000 }),
      db.customerCredit.findMany({ include: { customer: true }, orderBy: { createdAt: 'desc' }, take: 1000 }),
      getPureMetalBalance(),
    ]);

    // 2. Generate Master Excel Workbook
    const excelBuffer = await generateMasterAuditWorkbook({
      sales,
      inventory,
      girvi,
      credits,
    });
    zip.file(`NJMS_Master_Ledger_${dateStr}.xlsx`, excelBuffer);

    // 3. Database JSON Snapshot
    const rawSnapshot = {
      manifest: {
        system: 'Narayan Jewellers ERP v2.0',
        exportedAt: new Date().toISOString(),
        exportedBy: `${user.name} (${user.role})`,
        counts: {
          sales: sales.length,
          inventory: inventory.length,
          girvi: girvi.length,
          credits: credits.length,
        },
      },
      sales,
      inventory,
      girvi,
      credits,
    };

    const jsonString = JSON.stringify(rawSnapshot, (_, v) => (typeof v === 'bigint' ? v.toString() : v), 2);
    zip.file(`database_snapshot_${dateStr}.json`, jsonString);

    // 4. Pure Metal Balance Sheet
    zip.file('pure_metal_balance_summary.json', JSON.stringify(metalBalance, null, 2));

    // 5. Generate ZIP buffer
    const zipBuffer = await zip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: { level: 9 },
    });

    const checksumSha256 = crypto.createHash('sha256').update(zipBuffer).digest('hex');
    const fileName = `NJMS_EOD_Archive_${dateStr}_${Date.now()}.zip`;

    // Record audit log
    await db.backupAuditLog.create({
      data: {
        backupType: 'EOD_ARCHIVE_ZIP',
        destination: 'DIRECT_BROWSER_DOWNLOAD',
        fileName,
        fileSizeBytes: BigInt(zipBuffer.length),
        checksumSha256,
        encryptionAlgo: 'NONE_ZIP',
        status: 'SUCCESS',
        recordsCount: sales.length + inventory.length + girvi.length + credits.length,
        verifiedAt: new Date(),
        createdById: user.id,
      },
    });

    return new NextResponse(new Uint8Array(zipBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${fileName}"`,
        'X-Checksum-SHA256': checksumSha256,
      },
    });
  } catch (error: any) {
    console.error('EOD archive error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to generate EOD Archive' },
      { status: 500 }
    );
  }
}
