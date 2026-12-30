import { vendorOwed } from '@/server/services/vendorInterest';
import { todayInIndia } from '@/domain/dates';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { writeAuditLog } from '@/server/audit';
import { db } from '@/server/db';
import {
  RepledgeStatus,
  RepledgeEventType,
  Direction,
  FlowKind,
  PayMode,
  PayRefType,
  LocationType,
} from '@prisma/client';
import { GlPostingService } from '@/server/services/glPosting';
import { glAccountForPayMode } from '@/server/services/girviCompliance';
import { writeLog } from '@/server/services/activityLog';
import { guard } from '@/server/guard';
import { dayNumber } from '@/server/services/numbers';

export const dynamic = 'force-dynamic';

const rs = (p: bigint) => `₹${(Number(p) / 100).toLocaleString('en-IN')}`;

async function handlePOST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = params;
    const body = await req.json();
    const {
      principalPaidPaise = 0,
      interestPaidPaise = 0,
      paymentMode = 'BANK',
      fundAccountId,
      settlementDate,
      returnToLocationId,
      notes,
    } = body;

    const pPaid = BigInt(principalPaidPaise || 0);
    const iPaid = BigInt(interestPaidPaise || 0);
    const totalPaid = pPaid + iPaid;

    if (pPaid < 0n || iPaid < 0n || (totalPaid <= 0n && !body.linkId && !body.writeOffReason)) {
      return NextResponse.json({ ok: false, error: 'Settlement amount must be greater than zero' }, { status: 400 });
    }

    const repledgeLoan = await db.repledgeLoan.findUnique({
      where: { id },
      include: {
        links: true,
      },
    });

    if (!repledgeLoan) {
      return NextResponse.json({ ok: false, error: 'Re-pledge loan not found' }, { status: 404 });
    }

    if (repledgeLoan.status === RepledgeStatus.CLOSED) {
      return NextResponse.json({ ok: false, error: 'Re-pledge loan is already settled and closed' }, { status: 400 });
    }

    const setDate = settlementDate ? new Date(settlementDate) : new Date(todayInIndia());

    const owed = await vendorOwed(db, repledgeLoan, setDate.toISOString().slice(0, 10));
    if (pPaid > owed.principalPaise) {
      return NextResponse.json({ ok: false, error: `Only ${rs(owed.principalPaise)} of principal is owed on this lot` }, { status: 400 });
    }
    const principalAfter = owed.principalPaise - pPaid;
    const interestAfter = owed.interestPaise > iPaid ? owed.interestPaise - iPaid : 0n;
    const overrideReason = String(body.overrideReason || '').trim();
    const writeOffReason = String(body.writeOffReason || '').trim();
    if ((overrideReason || writeOffReason) && user.role !== 'OWNER') {
      return NextResponse.json({ ok: false, error: 'Only the owner can do this' }, { status: 403 });
    }
    if (writeOffReason && principalAfter > 0n) {
      return NextResponse.json({ ok: false, error: 'The principal must be paid in full before the lot is closed' }, { status: 400 });
    }

    // A packet comes back only against its own share of the principal and interest
    let shortNote = '';
    if (body.linkId) {
      const out = repledgeLoan.links.filter((l) => !l.returnedOn);
      const packet = out.find((l) => l.id === body.linkId);
      if (!packet) return NextResponse.json({ ok: false, error: 'This packet is not with the vendor' }, { status: 400 });
      const total = out.reduce((n, l) => n + l.allocatedPrincipalPaise, 0n);
      const mayStay = total - packet.allocatedPrincipalPaise;
      const principalNeeded = owed.principalPaise > mayStay ? owed.principalPaise - mayStay : 0n;
      const interestNeeded = out.length === 1 || total === 0n ? owed.interestPaise : (owed.interestPaise * packet.allocatedPrincipalPaise) / total;
      if (pPaid < principalNeeded || (iPaid < interestNeeded && !writeOffReason)) {
        const needed = `pay ${rs(principalNeeded)} principal and ${rs(interestNeeded)} interest`;
        if (!overrideReason) {
          return NextResponse.json({ ok: false, code: 'SHORT_PACKET', error: `To take this packet back, ${needed}.` }, { status: 409 });
        }
        shortNote = `Packet released short (${needed}): ${overrideReason}`;
      }
    }

    // Determine target location for returned items if closing
    let vaultLocationId = returnToLocationId;
    if (!vaultLocationId) {
      const vaultLoc = await db.storageLocation.findFirst({ where: { type: LocationType.VAULT } });
      vaultLocationId = vaultLoc?.id || null;
    }

    const [settlement, updatedLoan] = await db.$transaction(async (tx) => {
      // 1. Create settlement entry
      const voucherNo = await dayNumber(tx, 'STL', 'vendor_settlement');
      const st = await tx.repledgeSettlement.create({
        data: {
          voucherNo,
          loanId: id,
          vendorId: repledgeLoan.vendorId,
          settledOn: setDate,
          sequence: '1',
          systemPayablePaise: totalPaid,
          vendorAskingPaise: body.vendorAskingPaise ? BigInt(body.vendorAskingPaise) : totalPaid,
          varianceReason: body.varianceReason || null,
          paidPaise: totalPaid,
          mode: (paymentMode as PayMode) || PayMode.BANK,
          fundAccountId: fundAccountId || null,
          createdById: user.id,
        },
      });

      // 2. Compute total principal paid so far including this settlement
      const releaseLinkId: string | undefined = body.linkId;
      // Nothing left to pay, or the owner has written off what interest remained
      const isFullySettled = principalAfter === 0n && (interestAfter === 0n || Boolean(writeOffReason));

      let newStatus = repledgeLoan.status;
      if (releaseLinkId) {
        // Single packet release from multi-packet lot
        const targetLink = repledgeLoan.links.find((l) => l.id === releaseLinkId);
        if (targetLink && !targetLink.returnedOn) {
          await tx.repledgeLink.update({
            where: { id: releaseLinkId },
            data: { status: 'RETURNED', returnedOn: setDate },
          });
          if (vaultLocationId) {
            await tx.girviItem.updateMany({
              where: { girviLoanId: targetLink.girviId, isReleased: false },
              data: { locationId: vaultLocationId },
            });
            await tx.custodyMovement.create({
              data: {
                girviId: targetLink.girviId,
                itemIds: targetLink.itemIds || [],
                toLocationId: vaultLocationId,
                businessDate: setDate,
                reasonCode: 'REPLEDGE_PART_RETURN',
                byUserId: user.id,
                note: `Single packet released from Vendor Lot #${repledgeLoan.loanNo}`,
              },
            });
          }
        }
        const remainingLinks = repledgeLoan.links.filter((l) => l.id !== releaseLinkId && !l.returnedOn);
        newStatus = remainingLinks.length === 0 && isFullySettled ? RepledgeStatus.CLOSED : RepledgeStatus.PARTIAL;
      } else if (isFullySettled) {
        newStatus = RepledgeStatus.CLOSED;

        // Mark all links as returned and update custody
        await tx.repledgeLink.updateMany({
          where: { loanId: id, returnedOn: null },
          data: {
            status: 'RETURNED',
            returnedOn: setDate,
          },
        });

        // Update custody location for all linked items back from Vendor to Vault
        if (vaultLocationId) {
          for (const link of repledgeLoan.links) {
            await tx.girviItem.updateMany({
              where: { girviLoanId: link.girviId, isReleased: false },
              data: { locationId: vaultLocationId },
            });

            await tx.custodyMovement.create({
              data: {
                girviId: link.girviId,
                itemIds: link.itemIds || [],
                toLocationId: vaultLocationId,
                businessDate: setDate,
                reasonCode: 'REPLEDGE_RETURN',
                byUserId: user.id,
                note: `Vendor Lot #${repledgeLoan.loanNo} Settled & Returned to Vault`,
              },
            });
          }
        }
      } else if (totalPaid > 0n) {
        newStatus = RepledgeStatus.PARTIAL;
      }

      const uLoan = await tx.repledgeLoan.update({
        where: { id },
        data: {
          status: newStatus,
          closedAt: newStatus === RepledgeStatus.CLOSED ? setDate : undefined,
        },
      });

      await tx.repledgeEvent.create({
        data: {
          loanId: id,
          type: newStatus === RepledgeStatus.CLOSED ? RepledgeEventType.CLOSE : RepledgeEventType.SETTLEMENT,
          amountPaise: totalPaid,
          date: setDate,
          note: [writeOffReason && interestAfter > 0n ? `Interest ${rs(interestAfter)} written off: ${writeOffReason}` : '', shortNote, notes || `Settlement paid to ${repledgeLoan.vendorId}`]
            .filter(Boolean)
            .join(' · ')
            .slice(0, 190),
          byUserId: user.id,
        },
      });

      // 3. Post Cash Out ledger entry (Money paid to Financier)
      const paymentIds: string[] = [];
      if (pPaid > BigInt(0)) {
        const paid = await tx.payment.create({
          data: {
            businessDate: setDate,
            refType: PayRefType.REPLEDGE,
            refId: id,
            direction: Direction.OUT,
            flowKind: FlowKind.REPLEDGE_PRINCIPAL_OUT,
            mode: (paymentMode as PayMode) || PayMode.BANK,
            amountPaise: pPaid,
            fundAccountId: fundAccountId || null,
            createdById: user.id,
          },
        });
        paymentIds.push(paid.id);
      }

      if (iPaid > BigInt(0)) {
        const paid = await tx.payment.create({
          data: {
            businessDate: setDate,
            refType: PayRefType.REPLEDGE,
            refId: id,
            direction: Direction.OUT,
            flowKind: FlowKind.REPLEDGE_INTEREST_OUT,
            mode: (paymentMode as PayMode) || PayMode.BANK,
            amountPaise: iPaid,
            fundAccountId: fundAccountId || null,
            createdById: user.id,
          },
        });
        paymentIds.push(paid.id);
      }

      // Kept so that a wrong entry can be taken back exactly
      const returned = releaseLinkId
        ? repledgeLoan.links.filter((l) => l.id === releaseLinkId && !l.returnedOn).map((l) => l.id)
        : isFullySettled
          ? repledgeLoan.links.filter((l) => !l.returnedOn).map((l) => l.id)
          : [];
      await tx.repledgeSettlement.update({ where: { id: st.id }, data: { paymentIds: { payments: paymentIds, links: returned }, status: 'PAID' } });

      const glLines: Array<{ accountCode: string; debitPaise: bigint; creditPaise: bigint }> = [];
      if (pPaid > 0n) glLines.push({ accountCode: '2005', debitPaise: pPaid, creditPaise: 0n });
      if (iPaid > 0n) glLines.push({ accountCode: '4004', debitPaise: iPaid, creditPaise: 0n });
      glLines.push({ accountCode: glAccountForPayMode(paymentMode), debitPaise: 0n, creditPaise: totalPaid });

      if (totalPaid > 0n) await GlPostingService.postJournalEntry(tx, {
        journalDate: setDate,
        refType: 'REPLEDGE_SETTLE',
        refId: voucherNo,
        narration: `Vendor payment #${repledgeLoan.loanNo} to ${repledgeLoan.vendorId}`,
        createdById: user.id,
        lines: glLines,
      });

      await writeLog({
        module: 'REPLEDGE',
        entityType: 'REPLEDGE_LOAN',
        entityId: id,
        action: 'VENDOR_LOAN_SETTLED',
        after: { loanNo: repledgeLoan.loanNo, totalPaidPaise: totalPaid.toString(), newStatus, interestWrittenOffPaise: writeOffReason ? interestAfter.toString() : '0' },
        severity: shortNote || writeOffReason ? 'WARN' : undefined,
        reasonText: overrideReason || writeOffReason || undefined,
        userId: user.id,
        tx,
      });

      return [st, uLoan];
    });

    await writeAuditLog({
      userId: user.id,
      action: 'SETTLE_REPLEDGE_LOAN',
      entity: 'RepledgeLoan',
      entityId: id,
      after: {
        settlementId: settlement.id,
        totalPaidPaise: totalPaid.toString(),
        newStatus: updatedLoan.status,
      },
    });

    return NextResponse.json({
      ok: true,
      data: {
        settlementId: settlement.id,
        repledgeLoanId: id,
        totalPaidPaise: totalPaid.toString(),
        status: updatedLoan.status,
      },
    });
  } catch (error: any) {
    console.error('Settle repledge loan error:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Failed to settle repledge loan' }, { status: 500 });
  }
}

export const POST = guard('VENDOR_SETTLE', handlePOST, { once: true });
