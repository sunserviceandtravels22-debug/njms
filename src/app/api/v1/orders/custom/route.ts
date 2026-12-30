import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { writeAuditLog } from '@/server/audit';
import { db } from '@/server/db';
import { Metal, MakingType, PayRefType, FlowKind, Direction, PayMode } from '@prisma/client';
import { gramsToMg, mgToGrams } from '@/domain/weight';
import { rupeesToPaise, paiseToRupees } from '@/domain/money';
import { ensureAdvancePosted } from '@/server/services/orderAccounting';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const status = searchParams.get('status') || 'ALL';
    const customerId = searchParams.get('customerId') || undefined;
    const search = searchParams.get('search')?.trim() || '';
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
    const limit = 50;

    const whereClause: any = {};
    if (status !== 'ALL') whereClause.status = status;
    if (customerId) whereClause.customerId = customerId;
    if (search) {
      whereClause.OR = [
        { orderNo: { contains: search } },
        { ornamentTitle: { contains: search } },
        { customer: { name: { contains: search } } },
        { customer: { phone: { contains: search } } },
      ];
    }

    const orders = await db.customOrder.findMany({
      where: whereClause,
      include: {
        customer: true,
        jobCards: {
          include: {
            metalIssues: true,
          },
        },
        contactLogs: {
          orderBy: { calledAt: 'desc' },
          take: 3,
        },
      },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    });
    const total = await db.customOrder.count({ where: whereClause });

    const formatted = orders.map((o) => ({
      id: o.id,
      orderNo: o.orderNo,
      customerId: o.customerId,
      customer: o.customer,
      category: o.category,
      ornamentTitle: o.ornamentTitle,
      metal: o.metal,
      targetPurityPpt: o.targetPurityPpt,
      targetGrossWeightGrams: mgToGrams(o.targetGrossWeightMg),
      minAcceptableWeightGrams: mgToGrams(o.minAcceptableWeightMg),
      maxAcceptableWeightGrams: mgToGrams(o.maxAcceptableWeightMg),
      sizeDimension: o.sizeDimension,
      stoneRequirements: o.stoneRequirements,
      enamelMeenaDetails: o.enamelMeenaDetails,
      finishType: o.finishType,
      makingChargeType: o.makingChargeType,
      suggestedMakingRateRupees: paiseToRupees(o.suggestedMakingRatePaise),
      customAgreedMakingRateRupees: paiseToRupees(o.customAgreedMakingRatePaise),
      suggestedWastagePercent: Number(o.suggestedWastagePercent),
      customAgreedWastagePercent: Number(o.customAgreedWastagePercent),
      systemCalculatedEstimateRupees: paiseToRupees(o.systemCalculatedEstimatePaise),
      customAgreedQuotedPriceRupees: paiseToRupees(o.customAgreedQuotedPricePaise),
      isQuotedPriceCustomOverridden: o.isQuotedPriceCustomOverridden,
      orderDate: o.orderDate.toISOString().slice(0, 10),
      customerPromiseDate: o.customerPromiseDate.toISOString().slice(0, 10),
      karigarTargetDate: o.karigarTargetDate.toISOString().slice(0, 10),
      advanceDepositRupees: paiseToRupees(o.advanceDepositPaise),
      customerMetalDepositedGrams: mgToGrams(o.customerMetalDepositedMg),
      customerMetalTouchPpt: o.customerMetalTouchPpt,
      status: o.status,
      convertedSaleId: o.convertedSaleId,
      createdAt: o.createdAt.toISOString(),
      jobCards: o.jobCards.map((j) => ({
        id: j.id,
        cardNo: j.cardNo,
        karigarVendorId: j.karigarVendorId,
        issuedDate: j.issuedDate.toISOString().slice(0, 10),
        targetCompletionDate: j.targetCompletionDate.toISOString().slice(0, 10),
        metalIssuedGrams: mgToGrams(j.metalIssuedMg),
        finishedGrossGrams: j.finishedGrossMg ? mgToGrams(j.finishedGrossMg) : null,
        finishedNetGrams: j.finishedNetMg ? mgToGrams(j.finishedNetMg) : null,
        scrapReturnedGrams: j.scrapReturnedMg ? mgToGrams(j.scrapReturnedMg) : null,
        actualLossGrams: j.actualLossMg ? mgToGrams(j.actualLossMg) : null,
        makingLaborRateRupees: paiseToRupees(j.makingLaborRatePaise),
        totalLaborPaidRupees: paiseToRupees(j.totalLaborPaidPaise),
        status: j.status,
      })),
      contactLogs: o.contactLogs.map((l) => ({
        id: l.id,
        calledAt: l.calledAt.toISOString(),
        callOutcome: l.callOutcome,
        phoneDialed: l.phoneDialed,
        promisedVisitDate: l.promisedVisitDate ? l.promisedVisitDate.toISOString().slice(0, 10) : null,
        notes: l.notes,
      })),
    }));

    return NextResponse.json({ ok: true, orders: formatted, pagination: { page, total, totalPages: Math.max(1, Math.ceil(total / limit)) } });
  } catch (error: any) {
    console.error('Fetch custom orders error:', error);
    return NextResponse.json({ ok: false, error: 'Failed to fetch custom orders' }, { status: 500 });
  }
}

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const {
      customerId,
      category = 'Necklace',
      ornamentTitle,
      metal = 'GOLD',
      targetPurityPpt = 916,
      targetGrossWeightGrams,
      minAcceptableWeightGrams,
      maxAcceptableWeightGrams,
      sizeDimension,
      stoneRequirements,
      enamelMeenaDetails,
      finishType = 'YELLOW_GLOSS',
      makingChargeType = 'PER_GRAM',
      suggestedMakingRateRupees = 450,
      customAgreedMakingRateRupees = 450,
      suggestedWastagePercent = 6.5,
      customAgreedWastagePercent = 6.5,
      systemCalculatedEstimateRupees = 0,
      customAgreedQuotedPriceRupees = 0,
      orderDate,
      customerPromiseDate,
      karigarTargetDate,
      advanceDepositRupees = 0,
      customerMetalDepositedGrams = 0,
      customerMetalTouchPpt = 916,
      paymentMode = 'CASH',
    } = body;

    const advanceMode = (['UPI', 'BANK', 'CARD'].includes(String(paymentMode).toUpperCase())
      ? String(paymentMode).toUpperCase()
      : 'CASH') as PayMode;

    if (!customerId) {
      return NextResponse.json({ ok: false, error: 'Customer is required for custom order' }, { status: 400 });
    }
    if (!ornamentTitle?.trim()) {
      return NextResponse.json({ ok: false, error: 'Ornament title / description is required' }, { status: 400 });
    }

    const customer = await db.customer.findUnique({ where: { id: customerId } });
    if (!customer) {
      return NextResponse.json({ ok: false, error: 'Customer not found' }, { status: 404 });
    }

    const targetGrossG = parseFloat(targetGrossWeightGrams || '0');
    if (isNaN(targetGrossG) || targetGrossG <= 0) {
      return NextResponse.json({ ok: false, error: 'Target gross weight must be greater than zero' }, { status: 400 });
    }

    const targetGrossMg = gramsToMg(targetGrossG);
    const minAcceptableMg = minAcceptableWeightGrams ? gramsToMg(parseFloat(minAcceptableWeightGrams)) : Math.round(targetGrossMg * 0.95);
    const maxAcceptableMg = maxAcceptableWeightGrams ? gramsToMg(parseFloat(maxAcceptableWeightGrams)) : Math.round(targetGrossMg * 1.05);

    const now = new Date();
    const orderDateObj = orderDate ? new Date(orderDate) : now;
    const promiseDateObj = customerPromiseDate ? new Date(customerPromiseDate) : new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
    const karigarDateObj = karigarTargetDate ? new Date(karigarTargetDate) : new Date(promiseDateObj.getTime() - 3 * 24 * 60 * 60 * 1000);

    const currentYear = orderDateObj.getFullYear();
    const countThisYear = await db.customOrder.count({
      where: {
        createdAt: {
          gte: new Date(currentYear, 0, 1),
          lt: new Date(currentYear + 1, 0, 1),
        },
      },
    });
    const orderNo = `ORD-${currentYear}-${(countThisYear + 1).toString().padStart(4, '0')}`;

    const advancePaise = rupeesToPaise(parseFloat(advanceDepositRupees || '0'));
    const customerMetalMg = gramsToMg(parseFloat(customerMetalDepositedGrams || '0'));

    const customOrder = await db.$transaction(async (tx) => {
      const created = await tx.customOrder.create({
        data: {
          orderNo,
          customerId,
          category,
          ornamentTitle: ornamentTitle.trim(),
          metal: metal === 'SILVER' ? Metal.SILVER : Metal.GOLD,
          targetPurityPpt: parseInt(targetPurityPpt, 10),
          targetGrossWeightMg: targetGrossMg,
          minAcceptableWeightMg: minAcceptableMg,
          maxAcceptableWeightMg: maxAcceptableMg,
          sizeDimension: sizeDimension || null,
          stoneRequirements: stoneRequirements || null,
          enamelMeenaDetails: enamelMeenaDetails || null,
          finishType,
          makingChargeType: makingChargeType as MakingType,
          suggestedMakingRatePaise: rupeesToPaise(parseFloat(suggestedMakingRateRupees || '0')),
          customAgreedMakingRatePaise: rupeesToPaise(parseFloat(customAgreedMakingRateRupees || '0')),
          suggestedWastagePercent: suggestedWastagePercent,
          customAgreedWastagePercent: customAgreedWastagePercent,
          systemCalculatedEstimatePaise: rupeesToPaise(parseFloat(systemCalculatedEstimateRupees || '0')),
          customAgreedQuotedPricePaise: rupeesToPaise(parseFloat(customAgreedQuotedPriceRupees || '0')),
          isQuotedPriceCustomOverridden: customAgreedQuotedPriceRupees > 0 && customAgreedQuotedPriceRupees !== systemCalculatedEstimateRupees,
          orderDate: orderDateObj,
          customerPromiseDate: promiseDateObj,
          karigarTargetDate: karigarDateObj,
          advanceDepositPaise: advancePaise,
          customerMetalDepositedMg: customerMetalMg,
          customerMetalTouchPpt: parseInt(customerMetalTouchPpt, 10),
          status: 'BOOKED',
          createdById: user.id,
        },
      });

      // If advance received, post to cashbook
      if (advancePaise > 0n) {
        await tx.payment.create({
          data: {
            businessDate: orderDateObj,
            refType: PayRefType.SALE,
            refId: created.id,
            direction: Direction.IN,
            flowKind: FlowKind.ORDER_ADVANCE,
            mode: advanceMode,
            amountPaise: advancePaise,
            createdById: user.id,
          },
        });
      }

      await ensureAdvancePosted(tx, created, user.id, orderDateObj, advanceMode);

      return created;
    });

    // Write audit log
    await writeAuditLog({
      userId: user.id,
      action: 'CREATE_CUSTOM_ORDER',
      entityId: customOrder.id,
      entity: 'CustomOrder',
      after: {
        orderNo: customOrder.orderNo,
        customerName: customer.name,
        targetGrossGrams: targetGrossG,
        advanceRupees: paiseToRupees(advancePaise),
        promiseDate: promiseDateObj.toISOString().slice(0, 10),
      },
    });

    return NextResponse.json({
      ok: true,
      order: customOrder,
      message: `Custom order ${customOrder.orderNo} booked successfully!`,
    });
  } catch (error: any) {
    console.error('Create custom order error:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Failed to book custom order' }, { status: 500 });
  }
}

export const POST = guard('SALE_READ_WRITE', handlePOST, { once: true });
