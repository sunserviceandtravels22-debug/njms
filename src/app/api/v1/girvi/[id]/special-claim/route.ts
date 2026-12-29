import { todayInIndia } from '@/domain/dates';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { PinGate } from '@/server/auth/pinGate';
import { writeLog } from '@/server/services/activityLog';
import { writeAuditLog } from '@/server/audit';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const {
      claimType, // 'LOST_TICKET' | 'NOMINEE_DEATH_CLAIM'
      claimantName,
      claimantRelation,
      claimantIdType = 'Aadhaar',
      claimantIdNumber,
      deathCertificateRef,
      indemnityAccepted = false,
      notes,
      ownerPin,
    } = body;

    if (!['LOST_TICKET', 'NOMINEE_DEATH_CLAIM'].includes(claimType)) {
      return NextResponse.json({ ok: false, error: 'Invalid special claim type' }, { status: 400 });
    }

    const pinRes = await PinGate.authorize({
      currentUser: user as any,
      requiredTier: 'OWNER',
      pin: ownerPin,
    });
    if (!pinRes.authorized) {
      return NextResponse.json(
        { ok: false, error: pinRes.error || 'Owner PIN is required for Lost Ticket / Nominee Claim.' },
        { status: 403 }
      );
    }

    if (!claimantIdNumber?.trim()) {
      return NextResponse.json({ ok: false, error: 'Claimant ID number is mandatory' }, { status: 400 });
    }
    if (claimType === 'LOST_TICKET' && !indemnityAccepted) {
      return NextResponse.json(
        { ok: false, error: 'Signed indemnity / declaration confirmation is required for lost ticket.' },
        { status: 400 }
      );
    }
    if (claimType === 'NOMINEE_DEATH_CLAIM' && (!claimantName?.trim() || !deathCertificateRef?.trim())) {
      return NextResponse.json(
        { ok: false, error: 'Nominee/Heir name and Death Certificate reference are required.' },
        { status: 400 }
      );
    }

    const loan = await db.girviLoan.findUnique({ where: { id: params.id } });
    if (!loan) return NextResponse.json({ ok: false, error: 'Girvi loan not found' }, { status: 404 });

    const stamp = todayInIndia();
    const tagText =
      claimType === 'LOST_TICKET'
        ? `[LOST_TICKET verified ${stamp}: ID ${claimantIdType} ${claimantIdNumber}, Indemnity Signed]`
        : `[NOMINEE_CLAIM verified ${stamp}: ${claimantName} (${claimantRelation || 'Heir'}), ID ${claimantIdType} ${claimantIdNumber}, DeathCert: ${deathCertificateRef}]`;

    const updated = await db.$transaction(async (tx) => {
      const nextNotes = [loan.notes, tagText, notes?.trim()].filter(Boolean).join(' ').slice(0, 1500);
      const u = await tx.girviLoan.update({
        where: { id: loan.id },
        data: { notes: nextNotes },
      });

      await writeLog({
        module: 'GIRVI',
        entityType: 'GIRVI_LOAN',
        entityId: loan.id,
        action: claimType === 'LOST_TICKET' ? 'GIRVI_LOST_TICKET_CLEARED' : 'GIRVI_NOMINEE_CLAIM_CLEARED',
        pinUsedBy: pinRes.authorizedByUserId,
        reasonText: notes?.trim() || claimType,
        after: {
          loanNo: loan.loanNo,
          claimType,
          claimantName: claimantName || null,
          claimantRelation: claimantRelation || null,
          claimantIdType,
          claimantIdNumber,
          deathCertificateRef: deathCertificateRef || null,
        },
        userId: user.id,
        tx,
      });

      return u;
    });

    await writeAuditLog({
      userId: user.id,
      action: `GIRVI_${claimType}`,
      entity: 'GirviLoan',
      entityId: loan.id,
      after: { loanNo: loan.loanNo, claimantName, claimantIdNumber, deathCertificateRef },
    });

    return NextResponse.json({
      ok: true,
      message:
        claimType === 'LOST_TICKET'
          ? 'Lost ticket indemnity & ID verified. Duplicate ticket / release unlocked.'
          : 'Borrower death & nominee documentation verified and attached to contract.',
      data: { id: updated.id, loanNo: updated.loanNo, notes: updated.notes },
    });
  } catch (error: any) {
    console.error('Special claim error:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Failed to log special claim' }, { status: 500 });
  }
}

export const POST = guard('REVERSE_WRITE_OFF', handlePOST);
