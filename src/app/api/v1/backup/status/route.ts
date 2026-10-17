import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { createLocalDatabaseSnapshot } from '@/server/backup/localBackupService';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const logs = await db.backupAuditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 20,
    });

    const latest = logs[0] || null;
    const now = new Date();
    const hoursSinceLastBackup = latest
      ? Math.round((now.getTime() - new Date(latest.createdAt).getTime()) / (1000 * 60 * 60))
      : 999;

    const isHealthy = hoursSinceLastBackup <= 24;

    return NextResponse.json({
      ok: true,
      health: {
        isHealthy,
        statusText: isHealthy ? 'BACKUP HEALTHY (Last 24h Verified)' : 'BACKUP ATTENTION REQUIRED',
        lastBackupAt: latest ? latest.createdAt.toISOString() : null,
        hoursSinceLastBackup,
        totalBackups: logs.length,
      },
      logs: logs.map((l) => ({
        id: l.id,
        backupType: l.backupType,
        destination: l.destination,
        fileName: l.fileName,
        fileSizeBytes: l.fileSizeBytes.toString(),
        checksumSha256: l.checksumSha256,
        encryptionAlgo: l.encryptionAlgo,
        status: l.status,
        recordsCount: l.recordsCount,
        verifiedAt: l.verifiedAt ? l.verifiedAt.toISOString() : null,
        createdAt: l.createdAt.toISOString(),
      })),
    });
  } catch (error: any) {
    console.error('Backup status error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to fetch backup status' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    if (user.role !== 'OWNER' && user.role !== 'MANAGER') {
      return NextResponse.json(
        { ok: false, error: 'Triggering local server backup requires Manager/Owner privileges' },
        { status: 403 }
      );
    }

    const result = await createLocalDatabaseSnapshot(user.id);

    return NextResponse.json({
      ok: true,
      message: `Local encrypted backup ${result.fileName} completed successfully`,
      result: {
        fileName: result.fileName,
        fileSizeBytes: result.fileSizeBytes,
        checksumSha256: result.checksumSha256,
        totalRecords: result.totalRecords,
      },
    });
  } catch (error: any) {
    console.error('Create local backup error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to execute local backup' },
      { status: 500 }
    );
  }
}
