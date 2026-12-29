import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/server/db';
import { getSessionUser } from '@/server/auth';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const {
      customerId,
      channel = 'WHATSAPP',
      templateName,
      recipient,
      content,
      requiredPurpose = 'WHATSAPP_MARKETING',
    } = body;

    if (!recipient || !content) {
      return NextResponse.json(
        { ok: false, error: 'recipient and content are required' },
        { status: 400 }
      );
    }

    // DPDP Act 2023 Compliance check if customerId is provided
    if (customerId) {
      const revokedConsent = await db.consentRecord.findFirst({
        where: {
          customerId,
          purpose: requiredPurpose,
          granted: false,
        },
        orderBy: { createdAt: 'desc' },
      });

      if (revokedConsent) {
        return NextResponse.json(
          {
            ok: false,
            error: `DPDP_CONSENT_REVOKED: Customer has explicitly opted out of ${requiredPurpose}`,
            consentRevoked: true,
          },
          { status: 403 }
        );
      }
    }

    // Record in CommunicationLog
    const log = await db.communicationLog.create({
      data: {
        customerId: customerId || null,
        channel,
        templateName: templateName || 'FREE_TEXT',
        recipient,
        content,
        status: 'SENT',
        providerRef: `MSG-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      },
    });

    return NextResponse.json({
      ok: true,
      message: `${channel} message dispatched successfully`,
      data: {
        id: log.id,
        providerRef: log.providerRef,
        status: log.status,
      },
    });
  } catch (error: any) {
    console.error('Send Communication Error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to dispatch communication' },
      { status: 500 }
    );
  }
}

export const POST = guard('CUSTOMER_READ_WRITE', handlePOST);
