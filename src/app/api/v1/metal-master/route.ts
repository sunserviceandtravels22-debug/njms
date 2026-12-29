import { NextResponse } from 'next/server';
import { db } from '@/server/db';
import { getSessionUser } from '@/server/auth';
import { MetalMasterService } from '@/server/services/metalMasterService';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    let masters = await db.metalMaster.findMany({
      where: { active: true },
      orderBy: [{ metal: 'asc' }, { purityPpt: 'desc' }],
    });

    if (masters.length === 0) {
      await MetalMasterService.ensureMetalMaster();
      masters = await db.metalMaster.findMany({
        where: { active: true },
        orderBy: [{ metal: 'asc' }, { purityPpt: 'desc' }],
      });
    }

    return NextResponse.json({ ok: true, data: masters });
  } catch (error: any) {
    console.error('List Metal Master Error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to list metal masters' },
      { status: 500 }
    );
  }
}

async function handlePOST() {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    await MetalMasterService.ensureMetalMaster();
    return NextResponse.json({
      ok: true,
      message: 'Standard Sarafa Gold & Silver purity master seeded successfully',
    });
  } catch (error: any) {
    console.error('Seed Metal Master Error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to seed metal master' },
      { status: 500 }
    );
  }
}

export const POST = guard('MASTERS_WRITE', handlePOST);
