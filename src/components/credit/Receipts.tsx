// Implements: FR-CRD-04 | Screen: S-40 | Doc: docs/plans/2026-12-29-part8-udhari-khata.md §4 B9, C1
// Money received on one udhari: every receipt, with reversal and cheque results.
import { PaperButton } from '@/components/papers/PaperButton';
import React, { useState } from 'react';

export interface Receipt {
  id: string;
  receiptNo: string | null;
  paymentDate: string;
  createdAt: string;
  amountPaise: string;
  principalPaise: string;
  interestPaise: string;
  waivedInterestPaise: string;
  advancePaise: string;
  paymentMode: string;
  chequeNo: string | null;
  chequeStatus: string | null;
  reversedAt: string | null;
  reversalReason: string | null;
}

const money = (paise: string) => `₹${(Number(paise) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const button = 'min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800 disabled:opacity-50';

export default function Receipts({ creditId, payments, onChanged }: { creditId: string; payments: Receipt[]; onChanged: () => void }) {
  const [reversing, setReversing] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const send = async (path: string, body: object) => {
    setBusy(true);
    setMessage('');
    try {
      const res = await fetch(`/api/v1/credit/${creditId}/payments/${path}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      setMessage(json.ok ? json.message : json.error);
      if (json.ok) {
        setReversing(null);
        setReason('');
        onChanged();
      }
    } catch {
      setMessage('No connection. Nothing was changed.');
    } finally {
      setBusy(false);
    }
  };

  if (!payments.length) return null;
  const newestFirst = [...payments].sort((a, b) => b.paymentDate.localeCompare(a.paymentDate) || b.createdAt.localeCompare(a.createdAt));

  return (
    <section className="rounded-2xl border border-slate-200 bg-white">
      <h3 className="px-4 pt-3 text-sm font-bold text-slate-900">Receipts</h3>
      {message && <p role="status" className="px-4 pt-1 text-sm text-slate-700">{message}</p>}
      <ul className="divide-y divide-slate-200 px-4">
        {newestFirst.map((p) => (
          <li key={p.id} className="space-y-2 py-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className={`min-w-0 ${p.reversedAt ? 'text-slate-400 line-through' : 'text-slate-900'}`}>
                <p className="text-sm font-semibold tabular-nums">
                  {money(p.amountPaise)} · {p.paymentDate.slice(0, 10)} · {p.chequeNo ? `Cheque ${p.chequeNo}` : p.paymentMode}
                </p>
                <p className="text-xs text-slate-500">
                  {p.receiptNo ? `${p.receiptNo} · ` : ''}interest {money(p.interestPaise)}, principal {money(p.principalPaise)}
                  {Number(p.waivedInterestPaise) > 0 ? `, waived ${money(p.waivedInterestPaise)}` : ''}
                  {Number(p.advancePaise) > 0 ? `, advance ${money(p.advancePaise)}` : ''}
                </p>
              </div>
              {!p.reversedAt && <PaperButton type="UDHARI_RECEIPT" recordId={p.id} className={button}>Receipt</PaperButton>}
              {!p.reversedAt && reversing !== p.id && (
                <button type="button" className={button} onClick={() => { setReversing(p.id); setReason(''); }}>
                  Reverse
                </button>
              )}
            </div>
            {p.reversedAt && <p className="text-xs text-rose-700">Reversed: {p.reversalReason}</p>}
            {p.chequeStatus === 'PENDING' && !p.reversedAt && (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-amber-800">Cheque not cleared yet</span>
                <button type="button" className={button} disabled={busy} onClick={() => send(`${p.id}/cheque`, { status: 'CLEARED' })}>
                  Cleared
                </button>
                <button type="button" className={button} disabled={busy} onClick={() => send(`${p.id}/cheque`, { status: 'BOUNCED' })}>
                  Bounced
                </button>
              </div>
            )}
            {reversing === p.id && (
              <div className="flex flex-wrap gap-2">
                <input
                  aria-label="Reason for reversing"
                  placeholder="Why is this receipt wrong?"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-slate-300 px-3 text-base"
                />
                <button type="button" className={button} disabled={busy || !reason.trim()} onClick={() => send(`${p.id}/reverse`, { reason })}>
                  Reverse receipt
                </button>
                <button type="button" className={button} onClick={() => setReversing(null)}>
                  Keep it
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
