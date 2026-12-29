import { todayInIndia } from '@/domain/dates';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { writeAuditLog } from '@/server/audit';
import { safeJsonResponse } from '@/lib/json';
import {
  computeSarafaSaleItem,
  computeSaleTaxSummary,
  computeSaleTenderSplit,
  SarafaSaleItemInput,
  GstRegimeMode,
} from '@/domain/sales/sarafaSaleCalc';
import { PostingRules } from '@/server/services/postingRules';
import { ComplianceEngine } from '@/server/services/complianceEngine';
import { GlPostingService } from '@/server/services/glPosting';
import { glAccountForPayMode } from '@/server/services/girviCompliance';
import {
  PayMode,
  Direction,
  PayRefType,
  FlowKind,
  CustomerTag,
  RelationType,
  ItemStatus,
  CreditStatus,
  Metal,
  MakingType,
} from '@prisma/client';

import { markBilled } from '@/server/services/jangadMoney';
import { takeFromLot, WEIGHT_TOLERANCE_MG } from '@/domain/inventory/stockState';
import { syncStock } from '@/server/services/stockLedger';
import { guard } from '@/server/guard';
import { savedInvoice } from '@/server/services/invoice';
import { BillLineError, stockLines } from '@/server/services/billLines';
import { costOfSold, postCost } from '@/server/services/costOfGoods';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    // A repeated save of the same bill (double tap, retry) must not bill twice
    const requestKey = req.headers.get('Idempotency-Key')?.slice(0, 64) || null;
    if (requestKey) {
      const saved = await db.sale.findUnique({ where: { idempotencyKey: requestKey } });
      if (saved) {
        return NextResponse.json(
          { ok: false, code: 'ALREADY_SAVED', error: `This bill is already saved as invoice ${saved.invoiceNo}.` },
          { status: 409 }
        );
      }
    }

    const body = await req.json();
    const {
      customerId,
      customerName,
      customerPhone,
      customerPanAadhaar,
      invoiceDate,
      gstMode = 'STANDARD_3PCT',
      isInterState = false,
      invoiceDiscountPaise = 0,
      oldGoldPurchaseCostPaise = 0,
      items: screenItems = [],
      serviceChargePaise = 0,
      serviceNote,
      // Split Tenders
      cashPaise = 0,
      upiPaise = 0,
      upiUtr,
      cardPaise = 0,
      cardLast4,
      bankPaise = 0,
      bankRefNo,
      oldGoldVoucherIds = [],
      advanceAdjustedPaise = 0,
      fundAccountId,
      // Promissory Udhar terms (default Interest OFF; customizable at sale time)
      promiseDate,
      gracePeriodDays = 7,
      chargeInterestIfOverdue = false,
      interestPolicy = 'INTEREST_FREE_IF_ON_TIME',
      interestStartTrigger = 'AFTER_PROMISE_DATE',
      customInterestStartDate,
      ratePerMonthPct = 0,
      compoundingMode = 'SIMPLE',
      guarantorName,
      guarantorPhone,
      promissoryNoteSigned = false,
      notes,
    } = body;

    const serviceCharge = BigInt(serviceChargePaise || 0);
    if (serviceCharge < 0n) {
      return NextResponse.json({ ok: false, error: 'A service charge cannot be less than zero.' }, { status: 400 });
    }
    if (!Array.isArray(screenItems) || (screenItems.length === 0 && serviceCharge === 0n)) {
      return NextResponse.json(
        { ok: false, error: 'At least one jewelry item is required in the sale cart' },
        { status: 400 }
      );
    }

    // Metal lines must be stock pieces; metal and purity are taken from stock
    const items = await stockLines(db, screenItems as SarafaSaleItemInput[]);

    // 1. Compute each line item with strict Sarafa mathematical formulas
    const computedItems = items.map((it: SarafaSaleItemInput, idx: number) => {
      const grossMg = Math.round(Number(it.grossWeightMg) || 0);
      if (grossMg <= 0) {
        throw new Error(`Item ${idx + 1} (${it.name || 'Ornaments'}): Gross weight must be greater than zero`);
      }
      return {
        raw: it,
        calc: computeSarafaSaleItem({
          ...it,
          grossWeightMg: grossMg,
          tareWeightMg: Math.round(Number(it.tareWeightMg) || 0),
          stoneWeightMg: Math.round(Number(it.stoneWeightMg) || 0),
          ratePaisePerGram: BigInt(it.ratePaisePerGram || 0),
          makingValuePaise: BigInt(it.makingValuePaise || 0),
          stoneRatePerCaratPaise: it.stoneRatePerCaratPaise ? BigInt(it.stoneRatePerCaratPaise) : undefined,
          stoneCertificationPaise: it.stoneCertificationPaise ? BigInt(it.stoneCertificationPaise) : undefined,
          discountPaise: it.discountPaise ? BigInt(it.discountPaise) : undefined,
          hallmarkingFeePaise: it.hallmarkingFeePaise !== undefined ? BigInt(it.hallmarkingFeePaise) : undefined,
        }),
      };
    });

    // GST follows the owner's setting: off means no GST on any bill
    const gstRow = await db.setting.findUnique({ where: { key: 'gst.settings' } });
    const gstSetting = (gstRow?.value ?? {}) as { enabled?: boolean; jewelleryBp?: number };
    const billGstMode: GstRegimeMode = gstSetting.enabled === false ? 'EXEMPT' : (gstMode as GstRegimeMode);

    // 2. Compute Invoice Tax Summary (Standard 3% vs Margin Scheme Rule 32(5))
    const taxSummary = computeSaleTaxSummary({
      items: computedItems.map((c) => c.calc),
      invoiceDiscountPaise: BigInt(invoiceDiscountPaise || 0),
      serviceChargePaise: serviceCharge,
      gstMode: billGstMode,
      gstRateBp: gstSetting.jewelleryBp,
      isInterState: Boolean(isInterState),
      oldGoldPurchaseCostPaise: BigInt(oldGoldPurchaseCostPaise || 0),
    });

    // 3. Resolve Old Gold Voucher values if attached
    let oldGoldTotalPaise = 0n;
    let oldGoldVouchersList: any[] = [];
    if (Array.isArray(oldGoldVoucherIds) && oldGoldVoucherIds.length > 0) {
      oldGoldVouchersList = await db.oldGoldVoucher.findMany({
        where: { id: { in: oldGoldVoucherIds } },
      });
      oldGoldTotalPaise = oldGoldVouchersList.reduce(
        (sum, v) => sum + (v.totalAgreedPaise || 0n),
        0n
      );
    }

    // 4. Compute Split Tenders
    const cashInPaise = BigInt(cashPaise || 0);
    const upiInPaise = BigInt(upiPaise || 0);
    const cardInPaise = BigInt(cardPaise || 0);
    const bankInPaise = BigInt(bankPaise || 0);
    const advanceInPaise = BigInt(advanceAdjustedPaise || 0);

    const tenderSplit = computeSaleTenderSplit({
      finalInvoiceTotalPaise: taxSummary.finalInvoiceTotalPaise,
      cashPaise: cashInPaise,
      upiPaise: upiInPaise,
      cardPaise: cardInPaise,
      bankPaise: bankInPaise,
      oldGoldVoucherTotalPaise: oldGoldTotalPaise,
      advanceAdjustedPaise: advanceInPaise,
    });

    // No Cash / Bank / UPI / PAN blocking caps: accept any tender split freely.
    let finalPan = customerPanAadhaar?.trim() || null;

    // Resolve or Auto-Create Customer
    let finalCustomerId = customerId || null;
    let finalCustomerName = customerName?.trim() || 'Walk-in Customer';
    let finalCustomerPhone = customerPhone?.replace(/\D/g, '') || '';

    if (finalCustomerId) {
      const existingCust = await db.customer.findUnique({ where: { id: finalCustomerId } });
      if (existingCust) {
        finalCustomerName = existingCust.name;
        finalCustomerPhone = existingCust.phone || finalCustomerPhone;
        if (!finalPan && (existingCust as any).panNo) {
          finalPan = (existingCust as any).panNo;
        }
      }
    } else if (finalCustomerPhone && finalCustomerPhone.length >= 10) {
      let existingCust = await db.customer.findFirst({ where: { phone: finalCustomerPhone } });
      if (existingCust) {
        finalCustomerId = existingCust.id;
        finalCustomerName = existingCust.name;
      } else {
        const createdCust = await db.customer.create({
          data: {
            name: finalCustomerName,
            phone: finalCustomerPhone,
            relationType: RelationType.FATHER,
            tag: CustomerTag.STANDARD,
            createdById: user.id,
          },
        });
        finalCustomerId = createdCust.id;
      }
    } else if (tenderSplit.promissoryCreditPaise > 0n && finalCustomerName && finalCustomerName !== 'Walk-in Customer') {
      const createdCust = await db.customer.create({
        data: {
          name: finalCustomerName,
          phone: '',
          relationType: RelationType.FATHER,
          tag: CustomerTag.STANDARD,
          createdById: user.id,
        },
      });
      finalCustomerId = createdCust.id;
    }

    // Centralized Statutory Compliance Gate (Sprint 5: Rule 114B, Sec 269ST, PMLA)
    const compliance = await ComplianceEngine.checkTransaction({
      entityType: 'Sale',
      customerId: finalCustomerId || undefined,
      customerName: finalCustomerName,
      panOrAadhaar: finalPan || undefined,
      totalInvoicePaise: taxSummary.finalInvoiceTotalPaise,
      cashPaise: cashInPaise,
      isInterState: Boolean(isInterState),
      userId: user.id,
    });

    if (!compliance.allowed) {
      return NextResponse.json(
        {
          ok: false,
          error: compliance.message || 'Statutory compliance check failed',
          ruleCode: compliance.ruleCode,
          action: compliance.action,
        },
        { status: 400 }
      );
    }

    if (tenderSplit.promissoryCreditPaise > 0n) {
      if (!finalCustomerId) {
        return NextResponse.json(
          {
            ok: false,
            error:
              'Please select or enter a customer name to record Khata / Udhari balance.',
          },
          { status: 400 }
        );
      }
    }

    const saleDate = invoiceDate ? new Date(invoiceDate) : new Date(todayInIndia());
    const datePrefix = saleDate.toISOString().slice(2, 10).replace(/-/g, '');
    const idempotencyKey = requestKey || `POS-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    // Check HUID enforcement & GST Regime setting
    const policyRows = await db.setting.findMany({
      where: { key: { in: ['tax.gstRegime', 'sales.enforceHuid', 'sales.requireRate'] } },
    });
    const policyMap = new Map(policyRows.map((r) => [r.key, r.value]));
    // A metal line with no rate would sell the gold itself for nothing
    if (policyMap.get('sales.requireRate') !== false) {
      const noRate = items.find((it: SarafaSaleItemInput) => !(Number(it.ratePaisePerGram) > 0));
      if (noRate) {
        return NextResponse.json(
          { ok: false, error: `Enter today's ${noRate.metal === 'SILVER' ? 'silver' : 'gold'} rate for "${noRate.name || 'this item'}"` },
          { status: 400 },
        );
      }
    }
    const gstRegime = String(policyMap.get('tax.gstRegime') || 'REGULAR').toUpperCase();
    const enforceHuid = Boolean(policyMap.get('sales.enforceHuid') ?? false);

    if (enforceHuid && billGstMode !== 'EXEMPT') {
      const missingHuid = items.find(
        (it: SarafaSaleItemInput) => it.metal === 'GOLD' && (it.purityPpt || 916) >= 585 && !it.huid?.trim()
      );
      if (missingHuid) {
        return NextResponse.json(
          {
            ok: false,
            error: `BIS Hallmarking HUID (6-character alphanumeric) is required for gold ornament "${missingHuid.name}".`,
          },
          { status: 400 }
        );
      }
    }

    // 7. Atomic Database Execution
    const result = await db.$transaction(async (tx) => {
      // Step A0: Sequential gapless invoice numbering based on tax regime (GST vs Bill of Supply)
      const isTaxInvoice = billGstMode !== 'EXEMPT' && gstRegime === 'REGULAR';
      const counterKey = isTaxInvoice ? 'sale_gst_invoice_no' : 'sale_nongst_invoice_no';
      const counter = await tx.counter.upsert({
        where: { key: counterKey },
        update: { nextValue: { increment: 1 } },
        create: { key: counterKey, nextValue: 2 },
      });
      const seqVal = String(counter.nextValue - 1).padStart(5, '0');
      const invoiceNo = isTaxInvoice ? `GST-${seqVal}` : `BOS-${seqVal}`;

      // Step A: Create Sale Invoice
      const sale = await tx.sale.create({
        data: {
          invoiceNo,
          customerId: finalCustomerId,
          date: saleDate,
          gstEnabled: billGstMode !== 'EXEMPT',
          subtotalPaise: taxSummary.grossItemsPaise,
          serviceChargePaise: serviceCharge,
          serviceNote: serviceCharge > 0n ? String(serviceNote || 'Repair / polish').slice(0, 120) : null,
          discountPaise: taxSummary.totalDiscountPaise,
          taxablePaise: taxSummary.taxableValuePaise,
          gstPaise: taxSummary.totalGstPaise,
          roundOffPaise: taxSummary.roundOffPaise,
          oldGoldAdjPaise: oldGoldTotalPaise,
          advanceAdjustedPaise: advanceInPaise,
          promissoryCreditPaise: tenderSplit.promissoryCreditPaise,
          gstMode: billGstMode,
          cgstPaise: taxSummary.cgstPaise,
          sgstPaise: taxSummary.sgstPaise,
          igstPaise: taxSummary.igstPaise,
          totalPaise: taxSummary.finalInvoiceTotalPaise,
          paidPaise: tenderSplit.totalPaidUpfrontPaise,
          oldGoldVoucherId: oldGoldVouchersList[0]?.id || null,
          idempotencyKey,
          createdById: user.id,
          items: {
            create: computedItems.map((ci) => ({
              inventoryItemId: ci.raw.inventoryItemId || null,
              tagNo: ci.raw.tagNo || null,
              name: ci.raw.name,
              metal: ci.raw.metal === 'SILVER' ? Metal.SILVER : Metal.GOLD,
              purityPpt: ci.raw.purityPpt,
              grossWeightMg: ci.raw.grossWeightMg,
              tareWeightMg: ci.calc.netWeightMg < ci.raw.grossWeightMg ? ci.raw.grossWeightMg - ci.calc.netWeightMg : 0,
              stoneWeightMg: ci.raw.stoneWeightMg || 0,
              stoneCarats: ci.calc.stoneCaratsComputed ? ci.calc.stoneCaratsComputed : null,
              stoneValuePaise: ci.calc.stoneValuePaise,
              netWeightMg: ci.calc.netWeightMg,
              ratePaisePerGram: ci.raw.ratePaisePerGram,
              metalValuePaise: ci.calc.metalValuePaise,
              wastagePercent: ci.raw.wastagePercent || 0,
              wastageValuePaise: ci.calc.wastageValuePaise,
              hallmarkingFeePaise: ci.calc.hallmarkingFeePaise,
              discountPaise: ci.calc.discountPaise,
              piecesSold: Math.max(1, Number((ci.raw as any).piecesSold || 1)),
              huid: ci.raw.huid || null,
              hsn: ci.raw.hsn || (ci.raw.metal === 'SILVER' ? '7114' : '7113'),
              makingType:
                ci.raw.makingType === 'PERCENT'
                  ? MakingType.PERCENT
                  : ci.raw.makingType === 'FLAT'
                  ? MakingType.FLAT
                  : MakingType.PER_GRAM,
              makingValuePaise: ci.raw.makingValuePaise || 0n,
              makingChargePaise: ci.calc.makingChargePaise,
              totalPaise: ci.calc.itemSubtotalPaise,
            })),
          },
        },
        include: {
          items: true,
          customer: true,
        },
      });

      // Step B: Deduct Category Pieces & Weight or Mark Fully SOLD + Log Custody Movement
      const uncosted = [...sale.items];
      const sold: Array<{ metal: Metal; costPaise: bigint | null }> = [];
      for (const ci of computedItems) {
        if (ci.raw.inventoryItemId) {
          const inv = await tx.inventoryItem.findUnique({ where: { id: ci.raw.inventoryItemId } });
          const onJangad =
            inv?.status === ItemStatus.ON_APPROVAL && (await markBilled(tx, inv.id, finalCustomerId, sale.id));
          if (!inv || (!onJangad && inv.status !== ItemStatus.IN_STOCK && inv.status !== ItemStatus.ON_TRAY)) {
            throw new Error(`"${inv?.name ?? ci.raw.name}" is not in stock${inv ? ` (${inv.status})` : ''}. It was not billed.`);
          }
          // Only change the row if nobody else sold from it since it was read
          const unchanged = { id: inv.id, status: inv.status, quantity: inv.quantity, netWeightMg: inv.netWeightMg };
          const assertSaved = ({ count }: { count: number }) => {
            if (count !== 1) throw new Error(`"${inv.name}" was just changed on another screen. Please try again.`);
          };
          {
            // Cost leaves with the goods and is remembered on the bill line
            const costPaise = costOfSold(inv, ci.calc.netWeightMg);
            const lineIndex = uncosted.findIndex((l) => l.inventoryItemId === inv.id && l.netWeightMg === ci.calc.netWeightMg);
            if (lineIndex >= 0) {
              const [saleLine] = uncosted.splice(lineIndex, 1);
              await tx.saleItem.update({ where: { id: saleLine.id }, data: { costPaise } });
            }
            sold.push({ metal: inv.metal, costPaise });
            const piecesSold = Math.max(1, Number((ci.raw as any).piecesSold || 1));
            const isLot = inv.trackingMode !== 'UNIQUE' || inv.quantity > 1;

            if (isLot) {
              const left = takeFromLot(inv, { pieces: piecesSold, grossMg: ci.raw.grossWeightMg, netMg: ci.calc.netWeightMg });
              assertSaved(await tx.inventoryItem.updateMany({
                where: unchanged,
                data: {
                  quantity: left.quantity,
                  grossWeightMg: left.grossWeightMg,
                  netWeightMg: left.netWeightMg,
                  status: left.emptied ? ItemStatus.SOLD : ItemStatus.IN_STOCK,
                  ...(inv.trackingMode !== 'UNIQUE' && costPaise !== null ? { costPaise: inv.costPaise! - costPaise } : {}),
                },
              }));
            } else {
              if (ci.calc.netWeightMg > inv.netWeightMg + WEIGHT_TOLERANCE_MG) {
                throw new Error(`"${inv.name}" weighs ${(inv.netWeightMg / 1000).toFixed(3)} g in stock. It cannot be billed as ${(ci.calc.netWeightMg / 1000).toFixed(3)} g.`);
              }
              assertSaved(await tx.inventoryItem.updateMany({
                where: unchanged,
                data: {
                  quantity: 0,
                  status: ItemStatus.SOLD,
                },
              }));
            }
          }

          await tx.custodyMovement.create({
            data: {
              girviId: 'INVENTORY_SALE',
              itemIds: [ci.raw.inventoryItemId],
              toLocationId: 'CUSTOMER_POS_SALE',
              businessDate: saleDate,
              reasonCode: 'SALE_DISPATCH',
              byUserId: user.id,
              note: `Sold on Invoice #${invoiceNo} to ${finalCustomerName}`,
            },
          });
        }
      }

      await postCost(tx, { date: saleDate, refType: 'POS_SALE', invoiceNo, userId: user.id, rows: sold });
      await syncStock(tx, computedItems.map((c) => c.raw.inventoryItemId), { type: 'SALE', userId: user.id, refType: 'SALE', refId: sale.id });

      // Step C: Link Old Gold Vouchers to Sale
      if (oldGoldVouchersList.length > 0) {
        for (const ogv of oldGoldVouchersList) {
          await tx.oldGoldVoucher.update({
            where: { id: ogv.id },
            data: {
              disposition: 'SALE_EXCHANGE',
              linkedSaleId: sale.id,
            },
          });
        }
      }

      // Step D: Record Tender Payments in Cashbook
      const createdPayments: any[] = [];
      const tendersToRecord = [
        { amount: cashInPaise, mode: PayMode.CASH, label: 'Cash Tender' },
        { amount: upiInPaise, mode: PayMode.UPI, label: `UPI Tender ${upiUtr ? `(UTR: ${upiUtr})` : ''}` },
        { amount: cardInPaise, mode: PayMode.CARD, label: `Card Tender ${cardLast4 ? `(Last4: ${cardLast4})` : ''}` },
        { amount: bankInPaise, mode: PayMode.BANK, label: `Bank Transfer ${bankRefNo ? `(Ref: ${bankRefNo})` : ''}` },
      ];

      for (const t of tendersToRecord) {
        if (t.amount > 0n) {
          const p = await tx.payment.create({
            data: {
              businessDate: saleDate,
              refType: PayRefType.SALE,
              refId: invoiceNo,
              direction: Direction.IN,
              flowKind: FlowKind.SALE_RECEIPT,
              mode: t.mode,
              amountPaise: t.amount,
              fundAccountId: fundAccountId || null,
              createdById: user.id,
            },
          });
          createdPayments.push(p);
        }
      }

      // Step D2: Post across 5 Ledgers (Fine-Metal Ledger OUT + Outbox Event)
      await PostingRules.postSaleEvent(tx, {
        businessDate: saleDate,
        saleId: sale.id,
        byUserId: user.id,
        items: computedItems
          .filter((ci) => Boolean(ci.raw.inventoryItemId))
          .map((ci) => ({
            inventoryItemId: ci.raw.inventoryItemId as string,
            metal: ci.raw.metal === 'SILVER' ? Metal.SILVER : Metal.GOLD,
            purityPpt: ci.raw.purityPpt || (ci.raw.metal === 'SILVER' ? 800 : 916),
            grossWeightMg: ci.raw.grossWeightMg,
            fineWeightMg: ci.calc.fineWeightMg,
          })),
      });

      // Step E: Promissory Udhar / CustomerCredit Scaffolding
      let customerCreditRecord = null;
      if (tenderSplit.promissoryCreditPaise > 0n && finalCustomerId) {
        const creditNo = `CR-${datePrefix}-${Math.floor(1000 + Math.random() * 9000)}`;
        const resolvedPromiseDate = promiseDate
          ? new Date(promiseDate)
          : new Date(saleDate.getTime() + 30 * 86400000);
        if (resolvedPromiseDate.toISOString().slice(0, 10) < saleDate.toISOString().slice(0, 10)) {
          throw new BillLineError('The udhari due date cannot be before the bill date');
        }
        const derivedPolicy =
          interestStartTrigger === 'FROM_SALE_DATE'
            ? 'IMMEDIATE_MONTHLY_INTEREST'
            : interestStartTrigger === 'RETROACTIVE_FROM_SALE_DATE'
            ? 'RETROACTIVE_FROM_SALE_DATE'
            : interestPolicy;

        customerCreditRecord = await tx.customerCredit.create({
          data: {
            creditNo,
            saleId: sale.id,
            customerId: finalCustomerId,
            principalPaise: tenderSplit.promissoryCreditPaise,
            agreementDate: saleDate,
            promiseDate: resolvedPromiseDate,
            gracePeriodDays: Number.isInteger(Number(gracePeriodDays)) && Number(gracePeriodDays) >= 0 ? Number(gracePeriodDays) : 7,
            chargeInterestIfOverdue: Boolean(chargeInterestIfOverdue),
            interestPolicy: derivedPolicy,
            interestStartTrigger: interestStartTrigger || 'AFTER_PROMISE_DATE',
            customInterestStartDate: customInterestStartDate ? new Date(customInterestStartDate) : null,
            ratePerMonthPct: Boolean(chargeInterestIfOverdue) ? Number(ratePerMonthPct) || 0 : 0,
            compoundingMode,
            status: CreditStatus.OPEN,
            outstandingPrincipalPaise: tenderSplit.promissoryCreditPaise,
            guarantorName: guarantorName || null,
            guarantorPhone: guarantorPhone || null,
            promissoryNoteSigned: Boolean(promissoryNoteSigned),
            notes: notes || `Udhar balance from Sale #${invoiceNo}`,
            createdById: user.id,
          },
        });

        // Link creditId back on Sale
        await tx.sale.update({
          where: { id: sale.id },
          data: { creditId: customerCreditRecord.id },
        });
      }

      // Step F: Balanced Double-Entry GL Posting for Sale
      const totalMakingPaise = computedItems.reduce((s, c) => s + c.calc.makingChargePaise, 0n);
      const totalInvoiceDebit = taxSummary.finalInvoiceTotalPaise;
      const salesRevenueCredit =
        totalInvoiceDebit -
        taxSummary.cgstPaise -
        taxSummary.sgstPaise -
        taxSummary.igstPaise -
        totalMakingPaise;

      const debitLines: Array<{ accountCode: string; debitPaise: bigint; creditPaise: bigint }> = [
        ...(cashInPaise > 0n ? [{ accountCode: glAccountForPayMode('CASH'), debitPaise: cashInPaise, creditPaise: 0n }] : []),
        ...(upiInPaise > 0n ? [{ accountCode: glAccountForPayMode('UPI'), debitPaise: upiInPaise, creditPaise: 0n }] : []),
        ...(cardInPaise > 0n ? [{ accountCode: glAccountForPayMode('CARD'), debitPaise: cardInPaise, creditPaise: 0n }] : []),
        ...(bankInPaise > 0n ? [{ accountCode: glAccountForPayMode('BANK'), debitPaise: bankInPaise, creditPaise: 0n }] : []),
        ...(oldGoldTotalPaise > 0n ? [{ accountCode: '1008', debitPaise: oldGoldTotalPaise, creditPaise: 0n }] : []),
        ...(advanceInPaise > 0n ? [{ accountCode: '2007', debitPaise: advanceInPaise, creditPaise: 0n }] : []),
        ...(tenderSplit.promissoryCreditPaise > 0n
          ? [{ accountCode: '1005', debitPaise: tenderSplit.promissoryCreditPaise, creditPaise: 0n }]
          : []),
      ];

      const debitSum = debitLines.reduce((s, l) => s + l.debitPaise, 0n);
      const creditLines: Array<{ accountCode: string; debitPaise: bigint; creditPaise: bigint }> = [];
      if (salesRevenueCredit > 0n) {
        creditLines.push({ accountCode: '3001', debitPaise: 0n, creditPaise: salesRevenueCredit });
      }
      if (totalMakingPaise > 0n) {
        creditLines.push({ accountCode: '3002', debitPaise: 0n, creditPaise: totalMakingPaise });
      }
      if (taxSummary.cgstPaise > 0n) {
        creditLines.push({ accountCode: '2002', debitPaise: 0n, creditPaise: taxSummary.cgstPaise });
      }
      if (taxSummary.sgstPaise > 0n) {
        creditLines.push({ accountCode: '2003', debitPaise: 0n, creditPaise: taxSummary.sgstPaise });
      }
      if (taxSummary.igstPaise > 0n) {
        creditLines.push({ accountCode: '2004', debitPaise: 0n, creditPaise: taxSummary.igstPaise });
      }
      const creditSum = creditLines.reduce((s, l) => s + l.creditPaise, 0n);
      if (debitSum > creditSum) {
        creditLines.push({ accountCode: '3001', debitPaise: 0n, creditPaise: debitSum - creditSum });
      } else if (creditSum > debitSum) {
        debitLines.push({ accountCode: '4007', debitPaise: creditSum - debitSum, creditPaise: 0n });
      }

      if (debitSum > 0n) {
        await GlPostingService.postJournalEntry(tx, {
          journalDate: saleDate,
          refType: 'POS_SALE',
          refId: invoiceNo,
          narration: `${isTaxInvoice ? 'Tax Invoice' : 'Bill of Supply'} #${invoiceNo} — ${finalCustomerName}`,
          createdById: user.id,
          lines: [...debitLines, ...creditLines],
        });
      }

      return {
        sale,
        taxSummary,
        tenderSplit,
        payments: createdPayments,
        customerCredit: customerCreditRecord,
      };
    });

    // Keep the bill exactly as made; a problem here must not undo the saved sale
    await savedInvoice(result.sale.id, user.id).catch((error) => console.error('Bill copy not saved:', error));

    await writeAuditLog({
      userId: user.id,
      action: 'POS_SALE_COMPLETED',
      entity: 'Sale',
      entityId: result.sale.id,
      after: {
        invoiceNo: result.sale.invoiceNo,
        customerName: finalCustomerName,
        totalPaise: taxSummary.finalInvoiceTotalPaise.toString(),
        paidPaise: tenderSplit.totalPaidUpfrontPaise.toString(),
        promissoryCreditPaise: tenderSplit.promissoryCreditPaise.toString(),
        itemCount: computedItems.length,
        gstMode: billGstMode,
      },
    });

    return safeJsonResponse({
      ok: true,
      data: result,
    });
  } catch (error: any) {
    if (error instanceof BillLineError) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
    console.error('POS sale execution error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to complete POS sale transaction' },
      { status: 500 }
    );
  }
}

export const POST = guard('SALE_READ_WRITE', handlePOST);
