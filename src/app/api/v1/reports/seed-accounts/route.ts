import { NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { GlPostingService } from '@/server/services/glPosting';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

async function handlePOST() {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    await GlPostingService.ensureChartOfAccounts();

    return NextResponse.json({
      ok: true,
      message: 'Chart of accounts seeded successfully with standard Sarafa double-entry ledger accounts',
    });
  } catch (error: any) {
    console.error('Seed Accounts Error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to seed accounts' },
      { status: 500 }
    );
  }
}

export const POST = guard('EDIT_RATES_SETTINGS', handlePOST);
