import { todayInIndia } from '@/domain/dates';
import { vendorOwed } from '@/server/services/vendorInterest';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { gramsToMg, mgToGrams } from '@/domain/weight';
import { writeLog } from '@/server/services/activityLog';
import { LocationType, RecallStatus, RepledgeStatus } from '@prisma/client';
import { guard } from '@/server/guard';
import { PinGate } from '@/server/auth/pinGate';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const {
      linkId,
      sealIntact = true,
      conditionOk = true,
      measuredNetWeightGrams,
      discrepancyNote = '',
      returnLocationId,
      forceAcceptWithOwnerPin = false,
      ownerPin,
    } = body;

    if (!linkId) {
      return NextResponse.json({ ok: false, error: 'Re-pledge linkId is required' }, { status: 400 });
    }

    const link = await db.repledgeLink.findUnique({
      where: { id: linkId },
      include: { loan: { include: { links: true } } },
    });
    if (!link) return NextResponse.json({ ok: false, error: 'Re-pledge packet link not found' }, { status: 404 });

    const measuredMg =
      measuredNetWeightGrams !== undefined && measuredNetWeightGrams !== ''
        ? gramsToMg(parseFloat(measuredNetWeightGrams) || 0)
        : link.weightNetMg;

    const varianceMg = measuredMg - link.weightNetMg;
    const weightMismatch = Math.abs(varianceMg) > 50; // >0.05g tolerance
    const hasIssue = !sealIntact || !conditionOk || weightMismatch;

    if (hasIssue && !discrepancyNote.trim()) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Discrepancy detected (weight/seal/condition mismatch). Enter discrepancy details to log claim.',
        },
        { status: 400 }
      );
    }

    let targetVaultId = returnLocationId;
    if (!targetVaultId) {
      const vault = await db.storageLocation.findFirst({
        where: { type: LocationType.VAULT, active: true },
      });
      targetVaultId = vault?.id || null;
    }

    const now = new Date();

    // Accepting a return that does not match needs a real Owner PIN, not just a flag from the screen
    if (hasIssue && forceAcceptWithOwnerPin) {
      const pinResult = await PinGate.authorize({ currentUser: user as any, requiredTier: 'OWNER', pin: ownerPin });
      if (!pinResult.authorized) {
        return NextResponse.json({ ok: false, error: pinResult.error || 'Owner PIN required' }, { status: 403 });
      }
    }

    if (hasIssue && !forceAcceptWithOwnerPin) {
      // Hold in shop dispute / do NOT unlock customer release until resolved
      await writeLog({
        module: 'REPLEDGE',
        entityType: 'REPLEDGE_LINK',
        entityId: link.id,
        action: 'VENDOR_RETURN_DISCREPANCY',
        severity: 'CRITICAL',
        reasonText: discrepancyNote,
        after: {
          sealIntact,
          conditionOk,
          expectedNetGrams: mgToGrams(link.weightNetMg),
          measuredNetGrams: mgToGrams(measuredMg),
          varianceMg,
          discrepancyNote,
          uiStage: 'ITEM_RECEIVED',
          verifiedReturn: false,
        },
        userId: user.id,
        tx: db,
      });

      return NextResponse.json(
        {
          ok: false,
          code: 'RETURN_DISCREPANCY',
          error: `Return verification failed: Expected ${mgToGrams(link.weightNetMg)}g net vs measured ${mgToGrams(measuredMg)}g (seal intact: ${sealIntact ? 'Yes' : 'No'}). Incident logged and customer handover remains locked.`,
        },
        { status: 409 }
      );
    }

    await db.$transaction(async (tx) => {
      await tx.repledgeLink.update({
        where: { id: link.id },
        data: {
          status: 'RETURNED',
          returnedOn: now,
          recallStatus: RecallStatus.RECEIVED,
          recallReceivedAt: now,
        },
      });

      if (targetVaultId) {
        const itemIds = Array.isArray(link.itemIds) ? (link.itemIds as string[]) : [];
        if (itemIds.length > 0) {
          await tx.girviItem.updateMany({
            where: { id: { in: itemIds } },
            data: { locationId: targetVaultId },
          });
        } else {
          await tx.girviItem.updateMany({
            where: { girviLoanId: link.girviId, isReleased: false },
            data: { locationId: targetVaultId },
          });
        }

        await tx.custodyMovement.create({
          data: {
            girviId: link.girviId,
            itemIds: link.itemIds || [],
            toLocationId: targetVaultId,
            businessDate: now,
            reasonCode: 'REPLEDGE_RETURN_VERIFIED',
            refType: 'REPLEDGE',
            refId: link.loan.loanNo,
            byUserId: user.id,
            note: `Verified return from Vendor ${link.loan.vendorId} (${mgToGrams(measuredMg)}g net, Seal OK: ${sealIntact})`,
          },
        });
      }

      const otherOpenLinks = link.loan.links.filter((l) => l.id !== link.id && !l.returnedOn);
      const owed = await vendorOwed(tx, link.loan, todayInIndia());
      const closes = otherOpenLinks.length === 0 && owed.principalPaise === 0n && owed.interestPaise === 0n;
      await tx.repledgeLoan.update({
        where: { id: link.loanId },
        data: {
          status: closes ? RepledgeStatus.CLOSED : RepledgeStatus.PARTIAL,
          closedAt: closes ? now : undefined,
        },
      });

      await writeLog({
        module: 'REPLEDGE',
        entityType: 'REPLEDGE_LINK',
        entityId: link.id,
        action: 'VENDOR_RETURN_VERIFIED',
        after: {
          uiStage: 'VERIFIED',
          verifiedReturn: true,
          expectedNetGrams: mgToGrams(link.weightNetMg),
          measuredNetGrams: mgToGrams(measuredMg),
          varianceMg,
          sealIntact,
          conditionOk,
        },
        userId: user.id,
        tx,
      });
    });

    return NextResponse.json({
      ok: true,
      message: 'Vendor return verified cleanly! Ornaments returned to Vault and Customer Waapsi unlocked.',
    });
  } catch (error: any) {
    console.error('Verify vendor return error:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Failed to verify vendor return' }, { status: 500 });
  }
}

export const POST = guard('REPLEDGE_MANAGE', handlePOST);
