import { compareCustomers, CUSTOMER_SORTS, customerFigures, type CustomerSort } from '@/server/services/customerFigures';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { writeAuditLog } from '@/server/audit';
import { db } from '@/server/db';
import { CustomerTag, RelationType } from '@prisma/client';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const search = searchParams.get('search')?.trim() || '';
    const tag = searchParams.get('tag') as CustomerTag | null;
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '20', 10)));
    const skip = (page - 1) * limit;

    const whereClause: any = {};

    if (tag) {
      whereClause.tag = tag;
    }

    if (search) {
      whereClause.OR = [
        { name: { contains: search } },
        { nameHindi: { contains: search } },
        { phone: { contains: search } },
        { altPhone: { contains: search } },
        { relationName: { contains: search } },
        { identityDocNumber: { contains: search } },
        { city: { contains: search } },
        { sales: { some: { invoiceNo: { contains: search } } } },
        { girviLoans: { some: { loanNo: { contains: search } } } },
      ];
    }

    // Who owes money, and who is late
    const due = searchParams.get('due');
    if (due === 'DUES' || due === 'OVERDUE') {
      const late = due === 'OVERDUE' ? { lt: new Date() } : undefined;
      whereClause.AND = [
        {
          OR: [
            { customerCredits: { some: { status: { in: ['OPEN', 'PARTIAL', 'OVERDUE'] }, outstandingPrincipalPaise: { gt: 0 }, ...(late ? { promiseDate: late } : {}) } } },
            { girviLoans: { some: { status: { in: ['ACTIVE', 'PARTIAL', 'OVERDUE'] }, ...(late ? { dueDate: late } : {}) } } },
          ],
        },
      ];
    }

    const sort = searchParams.get('sort') as CustomerSort | null;
    const sorted = sort && CUSTOMER_SORTS.includes(sort);
    let customers;
    let total;
    let figures;
    if (sorted) {
      // Sorting by money or visits needs every match worked out first
      const all = await db.customer.findMany({ where: whereClause, select: { id: true, name: true } });
      figures = await customerFigures(all.map((c) => c.id));
      const order = all
        .map((c) => ({ id: c.id, name: c.name, f: figures!.get(c.id)! }))
        .sort((a, b) => compareCustomers(sort, a, b))
        .slice(skip, skip + limit)
        .map((c) => c.id);
      const rows = await db.customer.findMany({ where: { id: { in: order } } });
      customers = order.map((id) => rows.find((r) => r.id === id)!);
      total = all.length;
    } else {
      [customers, total] = await Promise.all([
        db.customer.findMany({ where: whereClause, orderBy: { createdAt: 'desc' }, skip, take: limit }),
        db.customer.count({ where: whereClause }),
      ]);
      figures = await customerFigures(customers.map((c) => c.id));
    }

    const formatted = customers.map((c: any) => ({
      ...c,
      // Counter staff see only the end of identity numbers
      ...(user.role === 'STAFF'
        ? { identityDocNumber: c.identityDocNumber ? `••••${String(c.identityDocNumber).slice(-4)}` : null, pan: c.pan ? `••••${String(c.pan).slice(-4)}` : null, identityDocPhotoUrl: null }
        : {}),
      ...figures.get(c.id)!,
      creditLimitPaise: c.creditLimitPaise.toString(),
      dob: c.dob ? c.dob.toISOString().split('T')[0] : null,
    }));

    return NextResponse.json({
      ok: true,
      data: formatted,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error: any) {
    console.error('Fetch customers error:', error);
    return NextResponse.json({ ok: false, error: 'Failed to fetch customers' }, { status: 500 });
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
      name,
      nameHindi,
      phone,
      altPhone,
      dob,
      relationType,
      relationName,
      address,
      city = 'Local',
      pincode,
      photoUrl,
      photoDriveUrl,
      identityDocType,
      identityDocNumber,
      identityDocPhotoUrl,
      tag = 'STANDARD',
      creditLimitPaise = 0,
      notes,
    } = body;

    if (!name || !name.trim()) {
      return NextResponse.json({ ok: false, error: 'Customer name is required' }, { status: 400 });
    }

    const cleanPhone = phone?.replace(/\D/g, '') || '';
    if (cleanPhone.length > 0 && cleanPhone.length < 10) {
      return NextResponse.json({ ok: false, error: 'If provided, phone number must be 10 digits' }, { status: 400 });
    }

    // UIDAI GRV-P5 compliance: mask first 8 digits if full 12-digit Aadhaar entered
    let cleanDocNum = identityDocNumber?.trim() || null;
    const isAadhaar = (identityDocType || '').toUpperCase().includes('AADHA');
    if (isAadhaar && cleanDocNum) {
      const digitsOnly = cleanDocNum.replace(/\D/g, '');
      if (digitsOnly.length === 12) {
        cleanDocNum = `XXXX-XXXX-${digitsOnly.slice(-4)}`;
      }
    }

    const newCustomer = await db.customer.create({
      data: {
        name: name.trim(),
        nameHindi: nameHindi?.trim() || null,
        phone: cleanPhone,
        altPhone: altPhone?.replace(/\D/g, '') || null,
        dob: dob ? new Date(dob) : null,
        relationType: (relationType as RelationType) || 'FATHER',
        relationName: relationName?.trim() || null,
        address: address?.trim() || null,
        city: city.trim(),
        pincode: pincode?.trim() || null,
        photoUrl: photoUrl || null,
        photoDriveUrl: photoDriveUrl?.trim() || null,
        identityDocType: identityDocType?.trim() || null,
        identityDocNumber: cleanDocNum,
        identityDocPhotoUrl: identityDocPhotoUrl || null,
        tag: (tag as CustomerTag) || 'STANDARD',
        creditLimitPaise: 0n,
        notes: notes?.trim() || null,
        createdById: user.id,
      },
    });

    await writeAuditLog({
      userId: user.id,
      action: 'CREATE_CUSTOMER',
      entity: 'Customer',
      entityId: newCustomer.id,
      after: {
        id: newCustomer.id,
        name: newCustomer.name,
        phone: newCustomer.phone,
        relationName: newCustomer.relationName,
      },
    });

    return NextResponse.json({
      ok: true,
      data: {
        ...newCustomer,
        creditLimitPaise: newCustomer.creditLimitPaise.toString(),
        dob: newCustomer.dob ? newCustomer.dob.toISOString().split('T')[0] : null,
      },
    });
  } catch (error: any) {
    console.error('Create customer error:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Failed to create customer' }, { status: 500 });
  }
}

export const POST = guard('CUSTOMER_READ_WRITE', handlePOST, { once: true });
