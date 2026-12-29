// Implements: FR-POS-07 | Doc: docs/plans/2026-12-29-part3-bills-receipts-khata-calculations.md §2.3
// A simple printed slip: order booking, cash voucher and the like.
import React from 'react';
import { printDocument } from '@/lib/print';
import { useShopInfo } from '@/lib/useShopInfo';

export interface Slip {
  title: string;
  number: string;
  rows: Array<[string, string]>;
}

export function PrintSlip({ slip, onClose }: { slip: Slip; onClose: () => void }) {
  const shop = useShopInfo();
  return (
    <div className="fixed inset-0 z-[70] bg-black/70 flex items-start justify-center p-4 overflow-y-auto">
      <div className="bg-canvas rounded-2xl w-full max-w-md">
        <div className="flex justify-end gap-2 p-3 border-b border-hairline">
          <button type="button" onClick={() => printDocument(slip.number, 'A5')} className="min-h-[44px] px-4 rounded-2xl bg-primary text-on-primary text-sm font-medium">
            Print
          </button>
          <button type="button" onClick={onClose} className="min-h-[44px] px-4 rounded-2xl border border-hairline text-sm text-ink">Close</button>
        </div>
        <div data-print-area className="p-5 bg-white text-black text-sm space-y-2">
          <p className="font-bold">{shop.name}</p>
          {(shop.address || shop.phone) && <p className="text-xs">{[shop.address, shop.phone].filter(Boolean).join(' · ')}</p>}
          <p className="font-semibold border-b border-black pb-1">
            {slip.title} · {slip.number}
          </p>
          {slip.rows
            .filter(([, value]) => value)
            .map(([label, value]) => (
              <p key={label} className="flex justify-between gap-3">
                <span>{label}</span>
                <strong className="text-right break-words">{value}</strong>
              </p>
            ))}
          <div className="flex justify-between pt-8 text-xs">
            <span className="border-t border-black pt-1">Customer / receiver</span>
            <span className="border-t border-black pt-1">For the shop</span>
          </div>
        </div>
      </div>
    </div>
  );
}
