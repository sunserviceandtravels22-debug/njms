// Implements: NFR-05 | Screen: S-92 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §14
// Owner downloads an encrypted copy of every table.
import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { collect, seal } from '@/server/backup/backupFormat';

export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await getSessionUser();
  if (!user || user.role !== 'OWNER') {
    return NextResponse.json({ ok: false, error: 'Only the owner can download a backup' }, { status: 403 });
  }
  try {
    const backup = await collect(db);
    const file = seal(backup, process.env.BACKUP_ENCRYPTION_KEY ?? '');
    const stamp = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Kolkata' }).replace(/[: ]/g, '-');
    const fileName = `njms-${stamp}.njms`;
    await db.backupAuditLog.create({
      data: {
        backupType: 'FULL_EXPORT',
        destination: 'DIRECT_BROWSER_DOWNLOAD',
        fileName,
        fileSizeBytes: BigInt(file.length),
        checksumSha256: crypto.createHash('sha256').update(file).digest('hex'),
        encryptionAlgo: 'AES-256-GCM',
        status: 'SUCCESS',
        recordsCount: Object.values(backup.counts).reduce((a, b) => a + b, 0),
        createdById: user.id,
      },
    });
    return new NextResponse(new Uint8Array(file), {
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': `attachment; filename="${fileName}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error: any) {
    console.error('Backup failed:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Backup failed' }, { status: 500 });
  }
}
