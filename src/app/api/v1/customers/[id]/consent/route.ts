import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/server/db';
import { getSessionUser } from '@/server/auth';
import { writeLog } from '@/server/services/activityLog';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const consents = await db.consentRecord.findMany({
      where: { customerId: params.id },
      orderBy: { createdAt: 'desc' },
    });

    const standardPurposes = [
      'WHATSAPP_MARKETING',
      'INVOICE_PDF',
      'PHOTO_STORAGE',
      'KYC_VERIFY',
    ];

    const statusMap: Record<string, boolean> = {};
    for (const p of standardPurposes) {
      const match = consents.find((c) => c.purpose === p);
      statusMap[p] = match ? match.granted && !match.revokedAt : true; // Default true at intake unless revoked
    }

    return NextResponse.json({
      ok: true,
      data: consents,
      purposes: statusMap,
    });
  } catch (error: any) {
    console.error('List Customer Consent Error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to list consents' },
      { status: 500 }
    );
  }
}

async function handlePOST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { purpose, granted = true, channel = 'COUNTER' } = body;

    if (!purpose) {
      return NextResponse.json({ ok: false, error: 'purpose is required' }, { status: 400 });
    }

    const consent = await db.$transaction(async (tx) => {
      const record = await tx.consentRecord.create({
        data: {
          customerId: params.id,
          purpose,
          granted: Boolean(granted),
          channel,
          revokedAt: granted ? null : new Date(),
        },
      });

      await writeLog({
        module: 'CUSTOMERS',
        entityType: 'CUSTOMER_CONSENT',
        entityId: record.id,
        action: granted ? 'CONSENT_GRANTED' : 'CONSENT_REVOKED',
        after: {
          customerId: params.id,
          purpose,
          granted,
          channel,
        },
        userId: user.id,
        tx,
      });

      return record;
    });

    return NextResponse.json({
      ok: true,
      message: `DPDP Consent for ${purpose} updated to ${granted ? 'GRANTED' : 'REVOKED'}`,
      data: consent,
    });
  } catch (error: any) {
    console.error('Update Customer Consent Error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to update consent' },
      { status: 500 }
    );
  }
}

export const POST = guard('CUSTOMER_READ_WRITE', handlePOST);
