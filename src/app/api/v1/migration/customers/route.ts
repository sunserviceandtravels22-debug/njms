import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/server/db';
import { getSessionUser } from '@/server/auth';
import { writeLog } from '@/server/services/activityLog';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || (user.role !== 'OWNER' && user.role !== 'MANAGER')) {
      return NextResponse.json(
        { ok: false, error: 'Forbidden: Requires OWNER or MANAGER privilege for data migration' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const { customers } = body;

    if (!Array.isArray(customers) || customers.length === 0) {
      return NextResponse.json(
        { ok: false, error: 'customers array is required and must not be empty' },
        { status: 400 }
      );
    }

    let imported = 0;
    let skipped = 0;
    const errors: string[] = [];

    for (const c of customers) {
      const cleanPhone = (c.phone || '').trim().replace(/\D/g, '').slice(-10);
      const cleanName = (c.name || '').trim();

      if (!cleanName || cleanPhone.length < 10) {
        skipped++;
        errors.push(`Skipped invalid row: Name='${cleanName}', Phone='${c.phone}'`);
        continue;
      }

      // Check existing customer
      const existing = await db.customer.findFirst({
        where: { phone: cleanPhone },
      });

      if (existing) {
        skipped++;
        continue;
      }

      await db.customer.create({
        data: {
          name: cleanName,
          phone: cleanPhone,
          address: c.address || null,
          city: c.city || 'Local',
          pan: c.pan || null,
          creditLimitPaise: c.creditLimitPaise ? BigInt(c.creditLimitPaise) : 0n,
          searchKey: `${cleanName} ${cleanPhone} ${c.city || ''}`.toLowerCase(),
          createdById: user.id,
        },
      });

      imported++;
    }

    await db.$transaction(async (tx) => {
      await writeLog({
        module: 'CUSTOMERS',
        entityType: 'DATA_MIGRATION',
        entityId: `MIG-${Date.now()}`,
        action: 'CUSTOMER_CSV_IMPORTED',
        after: {
          importedCount: imported,
          skippedCount: skipped,
          importedBy: user.name || user.id,
        },
        userId: user.id,
        tx,
      });
    });

    return NextResponse.json({
      ok: true,
      message: `Data migration completed: ${imported} customers imported, ${skipped} duplicate/invalid rows skipped.`,
      summary: {
        imported,
        skipped,
        errorCount: errors.length,
        errors: errors.slice(0, 10),
      },
    });
  } catch (error: any) {
    console.error('Customer Migration Error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to execute data migration' },
      { status: 500 }
    );
  }
}

export const POST = guard('REVERSE_WRITE_OFF', handlePOST);
