// Implements: FR-REP-06 | Screen: S-55 | Doc: docs/plans/2026-12-29-part3-bills-receipts-khata-calculations.md §2.3
// The paper that goes with a packet to a financier. Names are left off unless Settings say
// otherwise.
import React from 'react';
import { useBranding } from '@/lib/useBranding';
import { useShopInfo } from '@/lib/useShopInfo';
import { printDocument } from '@/lib/print';

const money = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const date = (d?: string | null) => (d ? d.slice(0, 10).split('-').reverse().join('/') : '—');

export function VendorSlip({ loan, onClose }: { loan: any; onClose: () => void }) {
  const branding = useBranding();
  const shop = useShopInfo();
  const links = (loan.linkedGirvis ?? []).filter((l: any) => !l.returnedOn);
  const net = links.reduce((n: number, l: any) => n + Number(l.weightNetGrams || 0), 0);

  return (
    <div className="fixed inset-0 z-[70] bg-black/70 flex items-start justify-center p-4 overflow-y-auto">
      <div className="bg-canvas rounded-2xl w-full max-w-xl">
        <div className="flex justify-end gap-2 p-3 border-b border-hairline">
          <button type="button" onClick={() => printDocument(loan.loanNo, 'A5')} className="min-h-[44px] px-4 rounded-2xl bg-primary text-on-primary text-sm font-medium">
            Print
          </button>
          <button type="button" onClick={onClose} className="min-h-[44px] px-4 rounded-2xl border border-hairline text-sm text-ink">Close</button>
        </div>
        <div data-print-area className="p-5 bg-white text-black text-sm space-y-3">
          <div className="border-b border-black pb-2">
            {branding.vendorShopName && <p className="text-base font-bold">{shop.name}</p>}
            {branding.vendorShopName && shop.phone && <p className="text-xs">{shop.phone}</p>}
            <p className="font-semibold">Packet slip · पैकेट पर्ची</p>
          </div>
          <p>
            Packet <strong>{loan.loanNo}</strong> · Date {date(loan.repledgeDate)}
          </p>
          {branding.vendorFinancierName && <p>To: <strong>{loan.vendorName ?? loan.vendorId}</strong></p>}
          <table data-nostack className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-black text-left">
                <th className="py-1">#</th>
                <th className="py-1">Items</th>
                <th className="py-1 text-right">Gross g</th>
                <th className="py-1 text-right">Net g</th>
              </tr>
            </thead>
            <tbody>
              {links.map((l: any, i: number) => (
                <tr key={l.linkId} className="border-b border-neutral-300 align-top">
                  <td className="py-1">{i + 1}</td>
                  <td className="py-1">
                    {(l.items ?? []).map((it: any) => it.ornamentType).join(', ') || 'Ornaments'}
                    {branding.vendorCustomerNames && l.customerName && <span className="block">{l.customerName}</span>}
                  </td>
                  <td className="py-1 text-right">{(l.items ?? []).reduce((n: number, it: any) => n + Number(it.grossWeightGrams || 0), 0).toFixed(3)}</td>
                  <td className="py-1 text-right">{Number(l.weightNetGrams || 0).toFixed(3)}</td>
                </tr>
              ))}
              <tr className="font-semibold">
                <td />
                <td className="py-1">Total</td>
                <td />
                <td className="py-1 text-right">{net.toFixed(3)}</td>
              </tr>
            </tbody>
          </table>
          <p>
            Amount <strong>{money(Number(loan.principalPaise) / 100)}</strong> at {(Number(loan.rateBp) / 100).toFixed(2)}% per {loan.ratePeriod === 'YEAR' ? 'year' : 'month'}
            {loan.dueDate && ` · due ${date(loan.dueDate)}`}
          </p>
          <div className="flex justify-between pt-8 text-xs">
            <span className="border-t border-black pt-1">Given by</span>
            <span className="border-t border-black pt-1">Received by</span>
          </div>
        </div>
      </div>
    </div>
  );
}
