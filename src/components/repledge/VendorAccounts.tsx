// Implements: FR-VGR-04 | Screen: S-55 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §6.5
// One card for each financier, with the statement to check against their book.
'use client';

import React, { useEffect, useState } from 'react';
import { printDocument } from '@/lib/print';

const rs = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

export function VendorAccounts() {
  const [rows, setRows] = useState<any[] | null>(null);
  const [printing, setPrinting] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/v1/repledge/vendors', { credentials: 'include' })
      .then((r) => r.json())
      .then((j) => setRows(j.ok ? j.data : []))
      .catch(() => setRows([]));
  }, []);

  useEffect(() => {
    if (!printing) return;
    printDocument(`Statement ${printing}`);
    setPrinting(null);
  }, [printing]);

  if (!rows) return <p className="text-sm text-muted">Loading…</p>;
  if (!rows.length) return <p className="text-sm text-muted">No vendors yet.</p>;
  return (
    <div className="space-y-2">
      {rows.map((v) => (
        <details key={v.name} className="rounded-xl border border-hairline px-3">
          <summary className="min-h-[56px] py-2 flex items-center justify-between gap-3 cursor-pointer">
            <span className="min-w-0">
              <span className="block text-sm text-ink break-words">{v.name}</span>
              <span className="block text-xs text-muted">{v.lots} open lot(s) · {v.packets} packet(s) with them{v.phone ? ` · ${v.phone}` : ''}</span>
            </span>
            <span className="shrink-0 text-right text-sm text-ink">
              {rs(v.principal + v.interest)}
              <span className="block text-xs text-muted">interest {rs(v.interest)}</span>
            </span>
          </summary>
          <div {...(printing === v.name ? { 'data-print-area': true } : {})} className="pb-3">
            <ul className="divide-y divide-hairline text-sm">
              {v.statement.map((s: any, i: number) => (
                <li key={i} className="py-1 flex justify-between gap-3">
                  <span className="min-w-0 text-muted break-words">{s.date.split('-').reverse().join('/')} · {s.what}</span>
                  <span className="shrink-0 text-ink">{rs(s.rupees)}</span>
                </li>
              ))}
              <li className="py-1 flex justify-between gap-3 font-medium text-ink">
                <span>Owed today, principal and interest</span>
                <span>{rs(v.principal + v.interest)}</span>
              </li>
            </ul>
          </div>
          <button type="button" className="mb-3 min-h-[44px] px-4 rounded-xl border border-hairline text-sm text-ink" onClick={() => setPrinting(v.name)}>
            Print statement
          </button>
        </details>
      ))}
    </div>
  );
}
