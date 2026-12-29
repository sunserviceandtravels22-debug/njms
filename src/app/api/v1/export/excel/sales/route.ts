import { todayInIndia } from '@/domain/dates';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { generateSalesRegisterExcel } from '@/server/export/excelService';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const sales = await db.sale.findMany({
      include: { customer: true },
      orderBy: { date: 'desc' },
      take: 2000,
    });

    const buffer = await generateSalesRegisterExcel(sales);
    const dateStr = todayInIndia();
    const fileName = `NJMS_Sales_Register_${dateStr}.xlsx`;

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${fileName}"`,
      },
    });
  } catch (error: any) {
    console.error('Export sales excel error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to export sales Excel' },
      { status: 500 }
    );
  }
}
