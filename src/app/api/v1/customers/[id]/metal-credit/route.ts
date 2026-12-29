import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/server/db';
import { getSessionUser } from '@/server/auth';
import { MetalMasterService } from '@/server/services/metalMasterService';
import { Metal } from '@prisma/client';
import { guard } from '@/server/guard';
import { writeAuditLog } from '@/server/audit';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const accounts = await db.customerMetalCredit.findMany({
      where: { customerId: params.id },
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json({
      ok: true,
      data: accounts.map((a) => ({
        ...a,
        balanceFineMg: a.balanceFineMg.toString(),
        balanceFineGrams: Number(a.balanceFineMg) / 1000,
        totalDepositedMg: a.totalDepositedMg.toString(),
        totalRedeemedMg: a.totalRedeemedMg.toString(),
      })),
    });
  } catch (error: any) {
    console.error('List Customer Metal Credit Error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to list metal credit accounts' },
      { status: 500 }
    );
  }
}

async function handlePOST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { action = 'DEPOSIT', metal = 'SILVER', grossWeightMg, purityPpt, accountNo, fineWeightMg, saleId, notes } = body;

    if (action === 'DEPOSIT') {
      if (!grossWeightMg || !purityPpt) {
        return NextResponse.json(
          { ok: false, error: 'grossWeightMg and purityPpt are required for metal deposit' },
          { status: 400 }
        );
      }

      const account = await MetalMasterService.depositMetal({
        customerId: params.id,
        metal: metal === 'SILVER' ? Metal.SILVER : Metal.GOLD,
        grossWeightMg: Number(grossWeightMg),
        purityPpt: Number(purityPpt),
        byUserId: user.id,
        notes,
      });

      await writeAuditLog({ userId: user.id, action: 'CUSTOMER_METAL_DEPOSIT', entity: 'Customer', entityId: params.id, after: { recorded: true } });
      return NextResponse.json({
        ok: true,
        message: 'Pure metal successfully credited to customer account',
        data: {
          ...account,
          balanceFineMg: account.balanceFineMg.toString(),
        },
      });
    }

    if (action === 'REDEEM') {
      if (!accountNo || !fineWeightMg) {
        return NextResponse.json(
          { ok: false, error: 'accountNo and fineWeightMg are required for metal redemption' },
          { status: 400 }
        );
      }

      const account = await MetalMasterService.redeemMetal({
        accountNo,
        fineWeightMg: Number(fineWeightMg),
        saleId: saleId || 'RETAIL_COUNTER',
        byUserId: user.id,
      });

      await writeAuditLog({ userId: user.id, action: 'CUSTOMER_METAL_REDEEM', entity: 'Customer', entityId: params.id, after: { recorded: true } });
      return NextResponse.json({
        ok: true,
        message: 'Metal credit balance successfully redeemed',
        data: {
          ...account,
          balanceFineMg: account.balanceFineMg.toString(),
        },
      });
    }

    return NextResponse.json({ ok: false, error: `Unsupported action: ${action}` }, { status: 400 });
  } catch (error: any) {
    console.error('Customer Metal Credit Mutation Error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to process metal credit' },
      { status: 500 }
    );
  }
}

export const POST = guard('PAYMENT_TAKE', handlePOST, { once: true });
