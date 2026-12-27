import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { runAuditIntegrityCheck } from '@/server/jobs/auditIntegrityCheck';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || (user.role !== 'OWNER' && user.role !== 'MANAGER')) {
      return NextResponse.json({ ok: false, error: 'Forbidden: Requires OWNER or MANAGER privilege' }, { status: 403 });
    }

    const result = await runAuditIntegrityCheck();
    return NextResponse.json({ ok: true, data: result });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message || 'Verification failed' }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const result = await runAuditIntegrityCheck();
    return NextResponse.json({ ok: true, data: result });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message || 'Verification failed' }, { status: 500 });
  }
}
