import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { HedgeDesk } from '@/server/services/hedgeDesk';
import { safeJsonResponse } from '@/lib/json';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const metal = (searchParams.get('metal') || 'GOLD').toUpperCase() as 'GOLD' | 'SILVER';

    const goldPosition = await HedgeDesk.computeNetPosition('GOLD');
    const silverPosition = await HedgeDesk.computeNetPosition('SILVER');

    return safeJsonResponse({
      ok: true,
      data: {
        gold: goldPosition,
        silver: silverPosition,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message || 'Failed to compute net metal position' }, { status: 500 });
  }
}
