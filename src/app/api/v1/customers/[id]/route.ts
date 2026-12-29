import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { writeAuditLog } from '@/server/audit';
import { db } from '@/server/db';
import { livePayments } from '@/server/services/udhariDue';
import { CustomerTag, RelationType } from '@prisma/client';
import { paiseToRupees } from '@/domain/money';
import { mgToGrams } from '@/domain/weight';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const customer = await db.customer.findUnique({
      where: { id: params.id },
      include: {
        sales: {
          orderBy: { date: 'desc' },
          include: { items: true },
        },
        girviLoans: {
          orderBy: { date: 'desc' },
          include: {
            items: {
              include: { location: true },
            },
          },
        },
      },
    });

    if (!customer) {
      return NextResponse.json({ ok: false, error: 'Customer not found' }, { status: 404 });
    }

    // Extract all girvi loan IDs for this customer
    const girviIds = customer.girviLoans.map((g) => g.id);

    // Fetch repledge links + direct OldGoldVouchers + CustomerCredit (Khata) in parallel
    const [repledgeLinks, oldGoldVouchersRaw, customerCreditsRaw] = await Promise.all([
      girviIds.length > 0
        ? db.repledgeLink.findMany({
            where: { girviId: { in: girviIds } },
            include: { loan: true },
          })
        : Promise.resolve([]),
      db.oldGoldVoucher.findMany({
        where: {
          OR: [
            { customerId: params.id },
            ...(customer.phone && customer.phone.trim().length >= 10
              ? [{ customerPhone: customer.phone.trim() }]
              : []),
          ],
        },
        include: { items: true },
        orderBy: { voucherDate: 'desc' },
        take: 100,
      }),
      db.customerCredit.findMany({
        where: { customerId: params.id },
        include: {
          payments: { orderBy: { paymentDate: 'desc' } },
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    // Format Sales History
    let totalSalesPaise = BigInt(0);
    const formattedSales = customer.sales.map((s) => {
      totalSalesPaise += s.totalPaise;
      return {
        id: s.id,
        invoiceNo: s.invoiceNo,
        date: s.date.toISOString().split('T')[0],
        totalRupees: paiseToRupees(s.totalPaise),
        totalPaise: s.totalPaise.toString(),
        paidRupees: paiseToRupees(s.paidPaise),
        oldGoldAdjRupees: paiseToRupees(s.oldGoldAdjPaise),
        status: s.status,
        itemsCount: s.items.length,
        items: s.items.map((i) => ({
          name: i.name,
          metal: i.metal,
          grossWeightGrams: mgToGrams(i.grossWeightMg),
          netWeightGrams: mgToGrams(i.netWeightMg),
          totalRupees: paiseToRupees(i.totalPaise),
        })),
      };
    });

    // Format Girvi Loans History
    let activeGirviCount = 0;
    let activeGirviPrincipalPaise = BigInt(0);
    let totalPledgedNetWeightMg = 0;

    const formattedGirvis = customer.girviLoans.map((g) => {
      const isActive = g.status === 'ACTIVE' || g.status === 'PARTIAL';
      if (isActive) {
        activeGirviCount++;
        activeGirviPrincipalPaise += g.principalPaise;
      }

      let loanNetMg = 0;
      let loanValuationPaise = BigInt(0);
      const items = g.items.map((i) => {
        loanNetMg += i.netWeightMg;
        totalPledgedNetWeightMg += i.netWeightMg;
        loanValuationPaise += i.valuationPaise;

        return {
          id: i.id,
          ornamentType: i.ornamentType,
          metal: i.metal,
          purity: i.purity,
          grossWeightGrams: mgToGrams(i.grossWeightMg),
          netWeightGrams: mgToGrams(i.netWeightMg),
          valuationRupees: paiseToRupees(i.valuationPaise),
          locationName: i.location?.name || 'Vault',
        };
      });

      // Find if this specific girvi is repledged
      const linkedRepledges = (repledgeLinks as any[]).filter((rl: any) => rl.girviId === g.id);

      return {
        id: g.id,
        loanNo: g.loanNo,
        date: g.date.toISOString().split('T')[0],
        dueDate: g.dueDate ? g.dueDate.toISOString().split('T')[0] : null,
        principalRupees: paiseToRupees(g.principalPaise),
        principalPaise: g.principalPaise.toString(),
        interestRatePerMonthPct: Number(g.interestRatePerMonthPct),
        status: g.status,
        netWeightGrams: mgToGrams(loanNetMg),
        valuationRupees: paiseToRupees(loanValuationPaise),
        items,
        isRepledged: linkedRepledges.some((r: any) => r.loan?.status === 'ACTIVE' && r.returnedOn === null),
        repledgeInfo: linkedRepledges.map((r: any) => ({
          repledgeLoanNo: r.loan?.loanNo || '',
          financierVendorId: r.loan?.vendorId || '',
          status: r.loan?.status || '',
          sentOn: r.sentOn ? r.sentOn.toISOString().split('T')[0] : null,
          returnedOn: r.returnedOn ? r.returnedOn.toISOString().split('T')[0] : null,
          allocatedRupees: paiseToRupees(r.allocatedPrincipalPaise),
        })),
      };
    });

    // Format Repledged Exposure
    const formattedRepledges = (repledgeLinks as any[]).map((rl: any) => ({
      linkId: rl.id,
      repledgeLoanNo: rl.loan?.loanNo || '',
      girviLoanNo: customer.girviLoans.find((g) => g.id === rl.girviId)?.loanNo || rl.girviId,
      financierVendorId: rl.loan?.vendorId || '',
      weightNetGrams: mgToGrams(rl.weightNetMg),
      allocatedRupees: paiseToRupees(rl.allocatedPrincipalPaise),
      status: rl.loan?.status || '',
      isReturned: rl.returnedOn !== null,
      sentOn: rl.sentOn ? rl.sentOn.toISOString().split('T')[0] : null,
      returnedOn: rl.returnedOn ? rl.returnedOn.toISOString().split('T')[0] : null,
    }));

    // Format Old Gold Vouchers directly from OldGoldVoucher table
    const formattedOldGold = oldGoldVouchersRaw.map((v) => {
      const totalGrossMg = v.items.reduce((s, it) => s + (it.grossWeightMg || 0), 0);
      const totalFineMg = v.items.reduce((s, it) => s + (it.fineWeightMg || 0), 0);
      return {
        id: v.id,
        voucherNo: v.voucherNo,
        date: v.voucherDate.toISOString().split('T')[0],
        disposition: v.disposition,
        paymentMode: v.paymentMode,
        grossWeightGrams: mgToGrams(totalGrossMg),
        fineWeightGrams: mgToGrams(totalFineMg),
        payableRupees: paiseToRupees(v.totalAgreedPaise),
        sellerName: v.customerName || customer.name,
        itemsCount: v.items.length,
        items: v.items.map((it) => ({
          id: it.id,
          metal: it.metal,
          category: it.category,
          purityLabel: it.purityLabel,
          grossWeightGrams: mgToGrams(it.grossWeightMg),
          netWeightGrams: mgToGrams(it.netWeightMg),
          agreedRupees: paiseToRupees(it.agreedPricePaise),
        })),
      };
    });

    // Format Khata / CustomerCredit Accounts
    let activeKhataCount = 0;
    let khataOutstandingPaise = 0n;
    const formattedCredits = customerCreditsRaw.map((c) => {
      const payments = livePayments(c.payments);
      const totalPaidPrincipal = payments.reduce((s, p) => s + p.principalPaise, 0n);
      const totalPaidInterest = payments.reduce((s, p) => s + p.interestPaise, 0n);
      const openPrincipal = c.principalPaise > totalPaidPrincipal ? c.principalPaise - totalPaidPrincipal : 0n;
      const linkedSale = c.saleId ? customer.sales.find((s) => s.id === c.saleId) : null;
      if (c.status !== 'CLOSED' && c.status !== 'WRITTEN_OFF' && openPrincipal > 0n) {
        activeKhataCount++;
        khataOutstandingPaise += openPrincipal;
      }
      return {
        id: c.id,
        creditNo: c.creditNo,
        invoiceNo: linkedSale?.invoiceNo || c.creditNo,
        saleDate: linkedSale?.date ? linkedSale.date.toISOString().split('T')[0] : c.agreementDate.toISOString().split('T')[0],
        promiseDate: c.promiseDate.toISOString().split('T')[0],
        status: c.status,
        principalRupees: paiseToRupees(c.principalPaise),
        openPrincipalRupees: paiseToRupees(openPrincipal),
        paidPrincipalRupees: paiseToRupees(totalPaidPrincipal),
        paidInterestRupees: paiseToRupees(totalPaidInterest),
        chargeInterestIfOverdue: c.chargeInterestIfOverdue,
        ratePerMonthPct: Number(c.ratePerMonthPct),
        compoundingMode: c.compoundingMode,
        paymentsCount: payments.length,
        notes: c.notes || '',
      };
    });

    // Customer 360 Summary Metrics
    const summary = {
      totalSalesRupees: paiseToRupees(totalSalesPaise),
      salesCount: customer.sales.length,
      activeGirviCount,
      activeGirviPrincipalRupees: paiseToRupees(activeGirviPrincipalPaise),
      totalPledgedNetWeightGrams: mgToGrams(totalPledgedNetWeightMg),
      activeRepledgedCount: formattedRepledges.filter((r: any) => !r.isReturned && r.status === 'ACTIVE').length,
      oldGoldVouchersCount: formattedOldGold.length,
      activeKhataCount,
      khataOutstandingRupees: paiseToRupees(khataOutstandingPaise),
    };

    return NextResponse.json({
      ok: true,
      data: {
        ...customer,
        creditLimitPaise: customer.creditLimitPaise.toString(),
        dob: customer.dob ? customer.dob.toISOString().split('T')[0] : null,
        sales: formattedSales,
        girviLoans: formattedGirvis,
        repledges: formattedRepledges,
        oldGoldVouchers: formattedOldGold,
        credits: formattedCredits,
        summary,
      },
    });
  } catch (error: any) {
    console.error('Fetch customer 360 error:', error);
    return NextResponse.json({ ok: false, error: 'Failed to fetch customer 360 profile' }, { status: 500 });
  }
}

async function handlePUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const existing = await db.customer.findUnique({ where: { id: params.id } });
    if (!existing) {
      return NextResponse.json({ ok: false, error: 'Customer not found' }, { status: 404 });
    }

    const body = await req.json();
    const {
      name,
      nameHindi,
      phone,
      altPhone,
      dob,
      relationType,
      relationName,
      address,
      city,
      pincode,
      photoUrl,
      photoDriveUrl,
      identityDocType,
      identityDocNumber,
      identityDocPhotoUrl,
      tag,
      notes,
    } = body;

    const cleanPhone =
      phone !== undefined ? (phone ? phone.replace(/\D/g, '') : '') : existing.phone;
    if (phone !== undefined && cleanPhone.length > 0 && cleanPhone.length < 10) {
      return NextResponse.json({ ok: false, error: 'If provided, phone number must be 10 digits' }, { status: 400 });
    }

    // UIDAI GRV-P5 compliance: mask first 8 digits if full 12-digit Aadhaar entered
    const effectiveDocType = identityDocType !== undefined ? identityDocType?.trim() || null : existing.identityDocType;
    let effectiveDocNum = identityDocNumber !== undefined ? identityDocNumber?.trim() || null : existing.identityDocNumber;
    if ((effectiveDocType || '').toUpperCase().includes('AADHA') && effectiveDocNum) {
      const digitsOnly = effectiveDocNum.replace(/\D/g, '');
      if (digitsOnly.length === 12) {
        effectiveDocNum = `XXXX-XXXX-${digitsOnly.slice(-4)}`;
      }
    }

    const updated = await db.customer.update({
      where: { id: params.id },
      data: {
        name: name ? name.trim() : existing.name,
        nameHindi: nameHindi !== undefined ? nameHindi?.trim() || null : existing.nameHindi,
        phone: cleanPhone,
        altPhone: altPhone !== undefined ? (altPhone ? altPhone.replace(/\D/g, '') : null) : existing.altPhone,
        dob: dob !== undefined ? (dob ? new Date(dob) : null) : existing.dob,
        relationType: relationType ? (relationType as RelationType) : existing.relationType,
        relationName: relationName !== undefined ? relationName?.trim() || null : existing.relationName,
        address: address !== undefined ? address?.trim() || null : existing.address,
        city: city !== undefined ? city?.trim() || 'Local' : existing.city,
        pincode: pincode !== undefined ? pincode?.trim() || null : existing.pincode,
        photoUrl: photoUrl !== undefined ? photoUrl?.trim() || null : existing.photoUrl,
        photoDriveUrl: photoDriveUrl !== undefined ? photoDriveUrl?.trim() || null : existing.photoDriveUrl,
        identityDocType: effectiveDocType,
        identityDocNumber: effectiveDocNum,
        identityDocPhotoUrl: identityDocPhotoUrl !== undefined ? identityDocPhotoUrl?.trim() || null : existing.identityDocPhotoUrl,
        tag: tag ? (tag as CustomerTag) : existing.tag,
        notes: notes !== undefined ? notes?.trim() || null : existing.notes,
      },
    });

    await writeAuditLog({
      userId: user.id,
      action: 'UPDATE_CUSTOMER',
      entity: 'Customer',
      entityId: updated.id,
      before: { name: existing.name, phone: existing.phone, city: existing.city, tag: existing.tag },
      after: { name: updated.name, phone: updated.phone, city: updated.city, tag: updated.tag },
    });

    return NextResponse.json({
      ok: true,
      data: {
        ...updated,
        creditLimitPaise: updated.creditLimitPaise.toString(),
        dob: updated.dob ? updated.dob.toISOString().split('T')[0] : null,
      },
    });
  } catch (error: any) {
    console.error('Update customer error:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Failed to update customer' }, { status: 500 });
  }
}

export const PUT = guard('CUSTOMER_READ_WRITE', handlePUT);
