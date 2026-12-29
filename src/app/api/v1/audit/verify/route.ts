import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { runAuditIntegrityCheck } from '@/server/jobs/auditIntegrityCheck';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest) {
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

export const POST = guard('VIEW_ACTIVITY_LOG', handlePOST);
export const GET = guard('VIEW_ACTIVITY_LOG', handlePOST);
