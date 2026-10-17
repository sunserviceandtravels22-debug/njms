import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { getPureMetalBalance } from '@/server/analytics/pureMetalBalanceService';
import { generateInventoryExcel } from '@/server/export/excelService';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const goldRate = parseFloat(searchParams.get('goldRate') || '7500');
    const silverRate = parseFloat(searchParams.get('silverRate') || '90');

    const report = await getPureMetalBalance(goldRate, silverRate);

    return NextResponse.json({
      ok: true,
      report,
    });
  } catch (error: any) {
    console.error('Pure metal balance error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to calculate pure metal balance' },
      { status: 500 }
    );
  }
}
