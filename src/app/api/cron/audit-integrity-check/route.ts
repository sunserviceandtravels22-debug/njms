import { NextRequest, NextResponse } from 'next/server';
import { runAuditIntegrityCheck } from '@/server/jobs/auditIntegrityCheck';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const secret = req.headers.get('x-cron-secret');
  if (!cronSecret || secret !== cronSecret) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const result = await runAuditIntegrityCheck();
    return NextResponse.json({ ok: true, data: result });
  } catch (error: any) {
    console.error('[AuditIntegrityCheck] cron failed:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Audit check failed' }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = req.headers.get('authorization');
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const result = await runAuditIntegrityCheck();
    return NextResponse.json({ ok: true, data: result });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
}
