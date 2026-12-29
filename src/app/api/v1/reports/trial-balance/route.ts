import { todayInIndia } from '@/domain/dates';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { GlPostingService } from '@/server/services/glPosting';
import { safeJsonResponse } from '@/lib/json';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

async function handleGET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    await GlPostingService.ensureChartOfAccounts();

    const { searchParams } = new URL(req.url);
    const asOfStr = searchParams.get('asOf');
    const asOf = asOfStr ? new Date(asOfStr) : new Date(todayInIndia());

    const result = await GlPostingService.getTrialBalance(asOf);

    return safeJsonResponse({
      ok: true,
      data: result,
    });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message || 'Failed to generate trial balance' }, { status: 500 });
  }
}

export const GET = guard('REPORTS_PROFIT_COST', handleGET);
