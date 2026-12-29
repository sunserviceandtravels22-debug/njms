import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser, verifyPin } from '@/server/auth';
import { writeAuditLog } from '@/server/audit';
import { db } from '@/server/db';
import { verifyScaleWeight, SARAFA_SCALE_TOLERANCE_MG } from '@/domain/inventory/scaleVerify';
import { gramsToMg } from '@/domain/weight';

import { refundDeposit } from '@/server/services/jangadMoney';
import { rupeesToPaise } from '@/domain/money';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

interface ReconcileAction {
  jangadItemId: string;
  action: 'RETURN_TO_STOCK' | 'CONVERT_TO_SALE';
  returnedScaleWeightGrams?: number;
  returnedScaleWeightMg?: number;
  managerPinOverride?: string;
  convertedSaleId?: string;
  notes?: string;
}

async function handlePUT(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const voucher = await db.jangadVoucher.findUnique({
      where: { id: params.id },
      include: {
        customer: true,
        items: {
          include: { inventoryItem: true },
        },
      },
    });

    if (!voucher) {
      return NextResponse.json({ ok: false, error: 'Jangad voucher not found' }, { status: 404 });
    }

    const body = await req.json();
    const reconciliations: ReconcileAction[] = body.reconciliations || [];

    if (!Array.isArray(reconciliations) || reconciliations.length === 0) {
      return NextResponse.json(
        { ok: false, error: 'No reconciliation items provided' },
        { status: 400 }
      );
    }

    const now = new Date();
    const scaleResults: Record<string, any> = {};

    // Validate and pre-check all return actions with scale weight
    for (const rec of reconciliations) {
      const jangadItem = voucher.items.find((i) => i.id === rec.jangadItemId);
      if (!jangadItem) {
        return NextResponse.json(
          { ok: false, error: `Jangad item ${rec.jangadItemId} not found on this voucher` },
          { status: 400 }
        );
      }

      if (jangadItem.status !== 'WITH_CUSTOMER') {
        return NextResponse.json(
          { ok: false, error: `Item ${jangadItem.inventoryItem.tagNo} is already reconciled (${jangadItem.status})` },
          { status: 400 }
        );
      }

      if (rec.action !== 'RETURN_TO_STOCK') {
        return NextResponse.json(
          {
            ok: false,
            error: `To sell ${jangadItem.inventoryItem.tagNo}, bill it on the Sales screen to ${voucher.customer.name}. The bill closes it on this jangad.`,
          },
          { status: 400 }
        );
      }

      if (rec.action === 'RETURN_TO_STOCK') {
        let measuredMg = 0;
        if (typeof rec.returnedScaleWeightMg === 'number') {
          measuredMg = Math.round(rec.returnedScaleWeightMg);
        } else if (typeof rec.returnedScaleWeightGrams === 'number') {
          measuredMg = gramsToMg(rec.returnedScaleWeightGrams);
        } else {
          return NextResponse.json(
            {
              ok: false,
              error: `Precision scale weight required when returning ${jangadItem.inventoryItem.tagNo} (${jangadItem.inventoryItem.name}) to vault`,
            },
            { status: 400 }
          );
        }

        const check = verifyScaleWeight({
          expectedGrossWeightMg: jangadItem.grossWeightMg,
          measuredWeightMg: measuredMg,
        });

        scaleResults[jangadItem.id] = check;

        if (!check.isWithinTolerance) {
          if (!rec.managerPinOverride) {
            return NextResponse.json(
              {
                ok: false,
                requiresManagerPin: true,
                error: `Scale variance on ${jangadItem.inventoryItem.tagNo} exceeds tolerance (${check.varianceMg}mg). Manager PIN required.`,
                scaleResult: check,
              },
              { status: 422 }
            );
          }

          // Verify manager PIN
          const managers = await db.user.findMany({
            where: { role: { in: ['OWNER', 'MANAGER'] }, active: true },
          });

          let pinValid = false;
          for (const mgr of managers) {
            if (await verifyPin(mgr.id, rec.managerPinOverride)) {
              pinValid = true;
              break;
            }
          }

          if (!pinValid) {
            return NextResponse.json(
              {
                ok: false,
                requiresManagerPin: true,
                error: 'Invalid Manager PIN. Weight variance override rejected.',
                scaleResult: check,
              },
              { status: 403 }
            );
          }
        }
      }
    }

    // Execute atomic transaction for reconciliation
    await db.$transaction(async (tx) => {
      for (const rec of reconciliations) {
        const jangadItem = voucher.items.find((i) => i.id === rec.jangadItemId)!;

        if (rec.action === 'RETURN_TO_STOCK') {
          let measuredMg = typeof rec.returnedScaleWeightMg === 'number'
            ? Math.round(rec.returnedScaleWeightMg)
            : gramsToMg(rec.returnedScaleWeightGrams!);

          const check = scaleResults[jangadItem.id];

          await tx.jangadItem.update({
            where: { id: jangadItem.id },
            data: {
              status: 'RETURNED_TO_STOCK',
              returnedAt: now,
              returnedScaleWeightMg: measuredMg,
              weightCheckPassed: check.isWithinTolerance || !!rec.managerPinOverride,
            },
          });

          // Return inventory item to stock
          await tx.inventoryItem.update({
            where: { id: jangadItem.inventoryItemId },
            data: { status: 'IN_STOCK' },
          });

          if (!check.isWithinTolerance) {
            await writeAuditLog({
              tx,
              userId: user.id,
              action: 'SECURITY_WEIGHT_VARIANCE',
              entityId: jangadItem.id,
              entity: 'JangadItem',
              after: {
                voucherNo: voucher.voucherNo,
                tagNo: jangadItem.inventoryItem.tagNo,
                expectedGrossWeightMg: jangadItem.grossWeightMg,
                returnedScaleWeightMg: measuredMg,
                varianceMg: check.varianceMg,
                severity: check.severity,
              },
            });
          }
        } else if (rec.action === 'CONVERT_TO_SALE') {
          await tx.jangadItem.update({
            where: { id: jangadItem.id },
            data: {
              status: 'BOUGHT_IN_SALE',
              returnedAt: now,
              convertedSaleId: rec.convertedSaleId || null,
            },
          });

          // Mark inventory item sold
          await tx.inventoryItem.update({
            where: { id: jangadItem.inventoryItemId },
            data: { status: 'SOLD' },
          });
        }
      }

      await refundDeposit(
        tx,
        voucher.voucherNo,
        rupeesToPaise(Number(body.refundDepositRupees) || 0),
        user.id,
        body.refundPaymentMode
      );

      // Check status of all items in voucher
      const allVoucherItems = await tx.jangadItem.findMany({
        where: { voucherId: voucher.id },
      });

      const anyRemaining = allVoucherItems.some((i) => i.status === 'WITH_CUSTOMER');
      const allSettled = allVoucherItems.every((i) => i.status !== 'WITH_CUSTOMER');

      const nextStatus = allSettled ? 'CLOSED' : (anyRemaining ? 'PARTIALLY_SETTLED' : 'CLOSED');

      await tx.jangadVoucher.update({
        where: { id: voucher.id },
        data: { status: nextStatus },
      });
    });

    // Write audit log
    await writeAuditLog({
      userId: user.id,
      action: 'RECONCILE_JANGAD_VOUCHER',
      entityId: voucher.id,
      entity: 'JangadVoucher',
      after: {
        voucherNo: voucher.voucherNo,
        customerName: voucher.customer.name,
        reconciledCount: reconciliations.length,
        actions: reconciliations.map((r) => ({ id: r.jangadItemId, action: r.action })),
      },
    });

    return NextResponse.json({
      ok: true,
      message: `Jangad voucher ${voucher.voucherNo} reconciled successfully`,
    });
  } catch (error: any) {
    console.error('Reconcile jangad error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to reconcile Jangad voucher' },
      { status: 500 }
    );
  }
}

export const PUT = guard('SALE_READ_WRITE', handlePUT);
