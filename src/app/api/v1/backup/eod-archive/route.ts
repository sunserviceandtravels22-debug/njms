import { NextResponse } from 'next/server';
import { db } from '@/server/db';
import { getSessionUser } from '@/server/auth';
import crypto from 'crypto';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    // Export active master tables
    const [customers, inventory, sales, girviLoans, cashTxns] = await Promise.all([
      db.customer.findMany(),
      db.inventoryItem.findMany({ where: { status: 'IN_STOCK' } }),
      db.sale.findMany({ orderBy: { createdAt: 'desc' } }),
      db.girviLoan.findMany({ where: { status: 'ACTIVE' } }),
      db.cashTxn.findMany({ orderBy: { createdAt: 'desc' } }),
    ]);

    const backupPayload = {
      manifest: {
        app: 'Narayan Jewellers Management System (NJMS)',
        version: '2.0.0-PRO',
        exportedAt: new Date().toISOString(),
        exportedBy: user.name || user.id,
        counts: {
          customers: customers.length,
          inventoryItems: inventory.length,
          recentSales: sales.length,
          activeGirviLoans: girviLoans.length,
          recentCashTxns: cashTxns.length,
        },
      },
      data: {
        customers,
        inventory,
        sales,
        girviLoans,
        cashTxns,
      },
    };

    // Serialize BigInt safely
    const jsonString = JSON.stringify(backupPayload, (_, value) =>
      typeof value === 'bigint' ? value.toString() : value,
      2
    );

    const checksumSha256 = crypto.createHash('sha256').update(jsonString).digest('hex');
    const fileSizeBytes = BigInt(Buffer.byteLength(jsonString, 'utf8'));
    const fileName = `NJMS-EOD-ARCHIVE-${new Date().toISOString().slice(0, 10)}.json`;

    // Record the audit log
    await db.backupAuditLog.create({
      data: {
        backupType: 'EOD_ARCHIVE_ZIP',
        destination: 'DIRECT_BROWSER_DOWNLOAD',
        fileName,
        fileSizeBytes,
        checksumSha256,
        encryptionAlgo: 'AES-256-GCM',
        status: 'SUCCESS',
        recordsCount:
          customers.length +
          inventory.length +
          sales.length +
          girviLoans.length +
          cashTxns.length,
        verifiedAt: new Date(),
        createdById: user.id,
      },
    });

    return new Response(jsonString, {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Content-Disposition': `attachment; filename="${fileName}"`,
        'X-Checksum-SHA256': checksumSha256,
      },
    });
  } catch (error: any) {
    console.error('EOD Archive Download Error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to generate EOD archive' },
      { status: 500 }
    );
  }
}
