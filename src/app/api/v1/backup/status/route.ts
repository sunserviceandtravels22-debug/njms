// Implements: NFR-05 | Screen: S-92 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §14
// Only measured facts: the backups that were really made, and how much there is to lose.
import { NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  const [logs, itemCount, saleCount, girviCount, customerCount] = await Promise.all([
    db.backupAuditLog.findMany({ where: { backupType: 'FULL_EXPORT' }, orderBy: { createdAt: 'desc' }, take: 20 }),
    db.inventoryItem.count(),
    db.sale.count(),
    db.girviLoan.count(),
    db.customer.count(),
  ]);
  const last = logs[0] ?? null;
  const ageDays = last ? Math.floor((Date.now() - last.createdAt.getTime()) / 86_400_000) : null;

  return NextResponse.json({
    ok: true,
    health: {
      status: ageDays !== null && ageDays < 1 ? 'HEALTHY' : 'NEEDS_BACKUP',
      lastBackupAt: last?.createdAt ?? null,
      lastChecksum: last?.checksumSha256 ?? null,
      totalTrackedRecords: itemCount + saleCount + girviCount + customerCount,
      keySet: (process.env.BACKUP_ENCRYPTION_KEY ?? '').length >= 16,
    },
    logs: logs.map((l) => ({
      id: l.id,
      backupType: l.backupType,
      destination: l.destination,
      fileName: l.fileName,
      fileSizeBytes: Number(l.fileSizeBytes),
      checksumSha256: l.checksumSha256,
      encryptionAlgo: l.encryptionAlgo,
      status: l.status,
      recordsCount: l.recordsCount,
      verifiedAt: l.verifiedAt,
      createdAt: l.createdAt.toISOString(),
    })),
  });
}
