import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { getTaxonomySuggestions, recordTaxonomyUsage } from '@/server/services/jewelleryTaxonomy';
import { Metal } from '@prisma/client';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const metalParam = searchParams.get('metal')?.toUpperCase();
    const query = searchParams.get('q') || '';
    const limit = parseInt(searchParams.get('limit') || '30', 10);

    const metal = metalParam === 'GOLD' || metalParam === 'SILVER' ? (metalParam as Metal) : undefined;

    const items = await getTaxonomySuggestions({
      metal,
      query,
      limit,
    });

    return NextResponse.json({ ok: true, data: items });
  } catch (error: any) {
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to fetch jewellery taxonomy' },
      { status: 500 }
    );
  }
}

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { metal, name, nameHi, defaultPurityPpt, hsnCode } = body;

    if (!metal || !name) {
      return NextResponse.json({ ok: false, error: 'metal and name are required' }, { status: 400 });
    }

    const recorded = await recordTaxonomyUsage({
      metal: metal as Metal,
      name,
      nameHi,
      defaultPurityPpt,
      hsnCode,
    });

    return NextResponse.json({ ok: true, data: recorded });
  } catch (error: any) {
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to record jewellery taxonomy' },
      { status: 500 }
    );
  }
}

export const POST = guard('MASTERS_WRITE', handlePOST);
