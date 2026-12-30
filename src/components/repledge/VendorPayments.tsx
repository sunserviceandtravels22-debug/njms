// Implements: FR-REP-03 | Screen: S-55 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §6
// What has been paid on one vendor lot, and taking a wrong payment back.
'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { PaperButton } from '@/components/papers/PaperButton';

interface Row {
  id: string;
  voucherNo: string;
  date: string;
  paidRupees: number;
  mode: string;
  reversed: boolean;
  packets: number;
}

export function VendorPayments({ loan, onClose, onChanged }: { loan: { id: string; loanNo: string; vendorId: string }; onClose: () => void; onChanged: () => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const json = await (await fetch(`/api/v1/repledge/${loan.id}/reverse`, { credentials: 'include' })).json();
    if (json.ok) setRows(json.data);
    else setError(json.error);
  }, [loan.id]);

  useEffect(() => {
    load();
  }, [load]);

  const reverse = async (row: Row) => {
    const reason = window.prompt(`Why is ${row.voucherNo} being reversed?`);
    if (!reason?.trim()) return;
    const packetsStillWithVendor = row.packets > 0 && window.confirm(`This payment also marked ${row.packets} packet(s) as returned. Are they in fact still with the vendor? OK = yes, still with the vendor.`);
    const pin = window.prompt('Manager or owner PIN (leave empty if you are the owner)') ?? '';
    const res = await fetch(`/api/v1/repledge/${loan.id}/reverse`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
      body: JSON.stringify({ settlementId: row.id, reason, pin, packetsStillWithVendor }),
    });
    const json = await res.json();
    if (!json.ok) return setError(json.error);
    setError('');
    load();
    onChanged();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center sm:p-4" onClick={onClose}>
      <div className="bg-surface border border-border rounded-t-2xl sm:rounded-2xl w-full max-w-md max-h-[85dvh] overflow-y-auto p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-base font-bold text-text">
          {loan.loanNo} · {loan.vendorId}
        </h3>
        {error && <p className="text-sm text-danger">{error}</p>}
        {!rows ? (
          !error && <p className="text-sm text-text-muted">Loading…</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-text-muted">Nothing has been paid on this lot yet.</p>
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((r) => (
              <li key={r.id} className="py-2 flex items-center justify-between gap-2 text-sm">
                <span className={r.reversed ? 'line-through text-text-muted' : 'text-text'}>
                  {r.voucherNo} · {r.date.split('-').reverse().join('/')} · ₹{r.paidRupees.toLocaleString('en-IN')} · {r.mode}
                </span>
                {!r.reversed && <PaperButton type="VENDOR_VOUCHER" recordId={r.id}>Voucher</PaperButton>}
                {!r.reversed && (
                  <button type="button" className="min-h-[44px] px-3 rounded-lg border border-border text-danger" onClick={() => reverse(r)}>
                    Reverse
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <button type="button" className="w-full min-h-[44px] rounded-xl border border-border text-text" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
