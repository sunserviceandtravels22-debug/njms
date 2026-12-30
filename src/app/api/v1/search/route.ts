import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { paiseToRupees } from '@/domain/money';
import { mgToGrams } from '@/domain/weight';
import { bestFirst, customerWhere, didYouMean } from '@/server/services/customerSearch';
import { customerFigures } from '@/server/services/customerFigures';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const q = searchParams.get('q')?.trim() || '';

    if (!q || q.length < 2) {
      return NextResponse.json({
        ok: true,
        data: { customers: [], udhari: [], inventory: [], sales: [], girvi: [], vendorLots: [], orders: [], cashbook: [] },
      });
    }

    // One matching for people, wherever they are searched from
    const person = customerWhere(q);

    const [customers, inventory, sales, girvi, vendorLots, orders, cashbook] = await Promise.all([
      db.customer.findMany({ where: person, take: 30 }).then((rows) => bestFirst(rows, q).slice(0, 6)),
      db.inventoryItem.findMany({
        where: {
          OR: [{ tagNo: { contains: q } }, { sku: { contains: q } }, { name: { contains: q } }, { huid: { contains: q } }],
        },
        take: 6,
      }),
      db.sale.findMany({
        where: { OR: [{ invoiceNo: { contains: q } }, { customer: person }] },
        include: { customer: true },
        orderBy: { date: 'desc' },
        take: 6,
      }),
      db.girviLoan.findMany({
        where: {
          OR: [{ loanNo: { contains: q } }, { customer: person }, { items: { some: { ornamentType: { contains: q } } } }],
        },
        include: {
          customer: true,
          items: { include: { location: true } },
        },
        orderBy: { date: 'desc' },
        take: 6,
      }),
      db.repledgeLoan.findMany({
        where: {
          OR: [{ loanNo: { contains: q } }, { vendorRefNo: { contains: q } }, { packetSealNo: { contains: q } }, { vendorId: { contains: q } }],
        },
        include: { links: true },
        take: 5,
      }),
      db.customOrder.findMany({
        where: { OR: [{ orderNo: { contains: q } }, { ornamentTitle: { contains: q } }, { customer: person }] },
        include: { customer: true },
        take: 5,
      }),
      // Cash and bank lines entered by hand
      db.payment.findMany({
        where: {
          refType: 'CASHBOOK',
          OR: [{ party: { contains: q } }, { note: { contains: q } }, { utr: { contains: q } }, { chequeNo: { contains: q } }],
        },
        orderBy: { businessDate: 'desc' },
        take: 5,
      }),
    ]);

    const udhari = await db.customerCredit.findMany({ where: { OR: [{ creditNo: { contains: q } }, { customer: person }] }, include: { customer: true }, orderBy: { agreementDate: 'desc' }, take: 5 });
    const figures = await customerFigures(customers.map((c) => c.id));
    const suggestions = customers.length ? [] : await didYouMean(q);

    // Check active repledge status for matching girvi loans
    const girviIds = girvi.map((g) => g.id);
    const activeRepledgeLinks = girviIds.length
      ? await db.repledgeLink.findMany({
          where: { girviId: { in: girviIds }, returnedOn: null },
          include: { loan: true },
        })
      : [];
    const repledgeMap = new Map(activeRepledgeLinks.map((rl) => [rl.girviId, rl]));

    const formattedCustomers = customers.map((c) => ({
      id: c.id,
      title: c.name,
      subtitle: `${c.phone} ${c.relationName ? `(${c.relationType}: ${c.relationName})` : ''}`,
      badge: c.tag,
      targetUrl: `/customers/${c.id}`,
      customerId: c.id,
      phone: c.phone,
      due: figures.get(c.id)?.dueRupees ?? 0,
      openGirvi: figures.get(c.id)?.openGirvi ?? 0,
      lateDays: figures.get(c.id)?.overdueDays ?? 0,
      lastVisit: figures.get(c.id)?.lastVisit ?? null,
    }));

    const formattedInventory = inventory.map((i) => ({
      id: i.id,
      title: `${i.name} (${i.metal})`,
      subtitle: `Tag: #${i.tagNo} • SKU: ${i.sku}${i.huid ? ` • HUID: ${i.huid}` : ''} • Net: ${mgToGrams(i.netWeightMg).toFixed(3)}g`,
      badge: i.status,
      targetUrl: `/inventory/${i.id}`,
    }));

    const formattedSales = sales.map((s) => ({
      id: s.id,
      title: `Bill #${s.invoiceNo}`,
      subtitle: `Client: ${s.customer?.name || 'Walk-in'} • Total: ₹${paiseToRupees(s.totalPaise).toLocaleString('en-IN')}`,
      badge: s.status,
      targetUrl: `/sales?search=${encodeURIComponent(s.invoiceNo)}`,
    }));

    const formattedGirvi = girvi.map((g) => {
      const repledge = repledgeMap.get(g.id);
      const locName = g.items.find((i) => i.location)?.location?.name;
      const place =
        g.status === 'REDEEMED'
          ? g.handoverState === 'SETTLED'
            ? 'Delivered to customer'
            : 'Ready for handover'
          : repledge && repledge.loan?.status === 'ACTIVE'
          ? `With Vendor (${repledge.loan.loanNo})`
          : `Locker: ${locName || 'Main Vault'}`;

      return {
        id: g.id,
        title: `Girvi #${g.loanNo} • ${place}`,
        subtitle: `${g.customer?.name || 'Customer'} (${g.customer?.phone || ''}) • ₹${paiseToRupees(g.principalPaise).toLocaleString('en-IN')} • ${g.items.length} item(s)`,
        badge: g.status,
        targetUrl: `/girvi?search=${encodeURIComponent(g.loanNo)}&open=${g.id}`,
      };
    });

    const formattedVendorLots = vendorLots.map((v) => ({
      id: v.id,
      title: `Vendor Lot #${v.loanNo}`,
      subtitle: `${v.vendorRefNo ? `Ref: ${v.vendorRefNo} • ` : ''}₹${paiseToRupees(v.principalPaise).toLocaleString('en-IN')} • ${v.links.length} packet(s)`,
      badge: v.status,
      targetUrl: `/repledge?search=${encodeURIComponent(v.loanNo)}`,
    }));

    const formattedOrders = orders.map((o) => ({
      id: o.id,
      title: `Order #${o.orderNo} — ${o.ornamentTitle}`,
      subtitle: `${o.customer?.name || 'Client'} • ${o.metal} • Target ${(o.targetGrossWeightMg / 1000).toFixed(2)}g`,
      badge: o.status,
      targetUrl: `/orders/custom?search=${encodeURIComponent(o.orderNo)}`,
    }));

    const formattedCashbook = cashbook.map((c) => ({
      id: c.id,
      title: `${c.direction === 'IN' ? 'Money in' : 'Money out'} ₹${paiseToRupees(c.amountPaise).toLocaleString('en-IN')}`,
      subtitle: `${c.businessDate.toISOString().slice(0, 10).split('-').reverse().join('/')} • ${c.party || c.note || c.purpose || ''}`,
      badge: c.mode,
      targetUrl: `/cashbook?search=${encodeURIComponent(c.party || c.note || '')}`,
    }));

    return NextResponse.json({
      ok: true,
      data: {
        customers: formattedCustomers,
        didYouMean: suggestions.map((c) => ({ id: c.id, name: c.name, phone: c.phone })),
        udhari: udhari.map((c) => ({
          id: c.id,
          title: `Udhari ${c.creditNo}`,
          subtitle: `${c.customer.name} • ₹${paiseToRupees(c.outstandingPrincipalPaise).toLocaleString('en-IN')} due`,
          badge: c.status,
          targetUrl: `/credit?search=${encodeURIComponent(c.creditNo)}`,
        })),
        inventory: formattedInventory,
        sales: formattedSales,
        girvi: formattedGirvi,
        vendorLots: formattedVendorLots,
        orders: formattedOrders,
        cashbook: formattedCashbook,
      },
    });
  } catch (error: any) {
    console.error('Universal Search error:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Search failed' }, { status: 500 });
  }
}
