import { todayInIndia } from '@/domain/dates';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { generateInventoryExcel } from '@/server/export/excelService';
import { canSeeCost } from '@/server/permissions';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const status = searchParams.get('status') || undefined;

    const items = await db.inventoryItem.findMany({
      where: status ? { status: status as any } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 2000,
    });

    const buffer = await generateInventoryExcel(canSeeCost(user.role) ? items : items.map((i) => ({ ...i, costPaise: null })));
    const dateStr = todayInIndia();
    const fileName = `NJMS_Inventory_Stock_${dateStr}.xlsx`;

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${fileName}"`,
      },
    });
  } catch (error: any) {
    console.error('Export inventory excel error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to export inventory Excel' },
      { status: 500 }
    );
  }
}
