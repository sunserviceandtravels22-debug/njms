// Implements: FR-GIR-16 | Screen: S-53 | Doc: docs/plans/2026-12-30-part10b-documents-and-counter-steps.md §6.2
// The counter steps for buying a borrower's pledged ornaments.
'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { PaperModal } from '@/components/papers/PaperModal';

const rs = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN')}`;
const field = 'w-full min-h-[44px] px-3 rounded-xl border border-hairline bg-canvas text-base text-ink';
const box = 'rounded-xl border border-hairline p-3 space-y-3';
const tick = 'flex items-center gap-3 min-h-[44px] text-sm text-ink';

export default function BuyBackPage() {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [keep, setKeep] = useState<string[]>([]);
  const [changes, setChanges] = useState<Record<string, { gross?: string; purity?: string }>>({});
  const [rate, setRate] = useState({ gold: '', silver: '' });
  const [quote, setQuote] = useState<any>(null);
  const [form, setForm] = useState({ difference: '', mode: 'CASH', witness: '', sellerName: '', owns: false, adult: false, clearUdhari: false, pin: '' });
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    const loanId = new URLSearchParams(window.location.search).get('loanId');
    if (!loanId) return setError('Open this from a girvi ticket');
    fetch(`/api/v1/girvi/buy-back?loanId=${loanId}`, { credentials: 'include' })
      .then((r) => r.json())
      .then((json) => {
        if (!json.ok) return setError(json.error);
        setData(json.data);
        setRate({ gold: String(json.data.goldRate || ''), silver: String(json.data.silverRate || '') });
        setPicked(json.data.loans.find((l: any) => l.id === loanId)?.items.map((i: any) => i.id) ?? []);
      })
      .catch(() => setError('No connection'));
  }, []);

  const body = () => ({
    customerId: data.customer.id,
    itemIds: picked,
    goldRatePaise: Math.round((Number(rate.gold) || 0) * 100),
    silverRatePaise: Math.round((Number(rate.silver) || 0) * 100),
    changes: Object.fromEntries(
      Object.entries(changes).map(([id, c]) => [id, { grossMg: c.gross ? Math.round(Number(c.gross) * 1000) : undefined, purityPct: c.purity ? Number(c.purity) : undefined }]),
    ),
  });

  const post = async (extra: Record<string, unknown>) =>
    (
      await fetch('/api/v1/girvi/buy-back', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify({ ...body(), ...extra }),
      })
    ).json();

  // The price and the difference follow every change
  useEffect(() => {
    if (!data || !picked.length) return setQuote(null);
    const timer = setTimeout(async () => {
      const json = await post({ action: 'quote' });
      if (json.ok) {
        setQuote(json.data);
        setError('');
      } else {
        setQuote(null);
        setError(json.error);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [data, picked, rate, changes]);

  const difference = quote ? (quote.excessPaise > 0 ? (['PAY', 'ADVANCE'].includes(form.difference) ? form.difference : 'PAY') : ['COLLECT', 'UDHARI', 'WAIVE', 'KEEP_OPEN'].includes(form.difference) ? form.difference : 'COLLECT') : '';

  const save = async () => {
    setSaving(true);
    setError('');
    const json = await post({
      difference,
      mode: form.mode,
      witness: form.witness,
      sellerName: form.sellerName,
      ownershipDeclared: form.owns,
      adultConfirmed: form.adult,
      clearUdhari: form.clearUdhari,
      keepForResale: keep,
      pin: form.pin || undefined,
    }).catch(() => ({ ok: false, error: 'No connection. Nothing was saved.' }));
    setSaving(false);
    if (!json.ok) return setError(json.error);
    setDone(json.data.voucherId);
  };

  const toggle = (list: string[], set: (v: string[]) => void, id: string) => set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  return (
    <div className="max-w-2xl mx-auto space-y-4 pb-28">
      <Link href="/girvi" className="min-h-[44px] inline-flex items-center text-sm text-link">← Girvi</Link>
      <h1 className="text-xl font-medium text-ink">Customer sells the pledged ornaments to you</h1>
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      {!data ? (
        !error && <p className="text-sm text-muted">Loading…</p>
      ) : done ? (
        <>
          <p className="text-success text-sm">✓ Saved. Take back the original ticket and give the receipt.</p>
          <PaperModal request={{ type: 'BUY_BACK', recordId: done }} onClose={() => (window.location.href = `/customers/${data.customer.id}`)} />
        </>
      ) : (
        <>
          <p className="text-sm text-ink">{data.customer.name} · {data.customer.phone}</p>

          <section className={box}>
            <h2 className="text-base font-medium text-ink">1. What is being sold, weighed again in front of them</h2>
            {data.loans.map((loan: any) => (
              <div key={loan.id}>
                <p className="text-xs text-muted">{loan.loanNo}</p>
                {loan.items.map((item: any) => (
                  <div key={item.id} className="border-b border-hairline py-1">
                    <label className={tick}>
                      <input type="checkbox" className="w-5 h-5" checked={picked.includes(item.id)} onChange={() => toggle(picked, setPicked, item.id)} />
                      {item.name} · {item.grossGrams} g {item.purity}
                    </label>
                    {picked.includes(item.id) && (
                      <div className="grid grid-cols-2 gap-2 pb-2">
                        <label className="text-xs text-muted">Gross now (g)<input className={field} type="number" inputMode="decimal" step="0.001" placeholder={String(item.grossGrams)} value={changes[item.id]?.gross ?? ''} onChange={(e) => setChanges({ ...changes, [item.id]: { ...changes[item.id], gross: e.target.value } })} /></label>
                        <label className="text-xs text-muted">Purity tested (%)<input className={field} type="number" inputMode="decimal" step="0.1" placeholder="as on ticket" value={changes[item.id]?.purity ?? ''} onChange={(e) => setChanges({ ...changes, [item.id]: { ...changes[item.id], purity: e.target.value } })} /></label>
                        <label className={`${tick} col-span-2`}>
                          <input type="checkbox" className="w-5 h-5" checked={keep.includes(item.id)} onChange={() => toggle(keep, setKeep, item.id)} />
                          Keep this one to sell again (gets a tag)
                        </label>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ))}
          </section>

          <section className={box}>
            <h2 className="text-base font-medium text-ink">2. Agreed rate, per gram of fine metal</h2>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs text-muted">Gold ₹/g<input className={field} type="number" inputMode="decimal" value={rate.gold} onChange={(e) => setRate({ ...rate, gold: e.target.value })} /></label>
              <label className="text-xs text-muted">Silver ₹/g<input className={field} type="number" inputMode="decimal" value={rate.silver} onChange={(e) => setRate({ ...rate, silver: e.target.value })} /></label>
            </div>
          </section>

          {quote && (
            <section className={box}>
              <h2 className="text-base font-medium text-ink">3. Price against the loan</h2>
              {quote.items.map((i: any) => (
                <p key={i.id} className="flex justify-between gap-3 text-sm text-muted">
                  <span>{i.name} · {(i.netMg / 1000).toFixed(3)} g at {i.purityPct}%</span>
                  <span className="text-ink">{rs(i.pricePaise)}</span>
                </p>
              ))}
              <p className="flex justify-between text-sm font-medium text-ink"><span>Price</span><span>{rs(quote.pricePaise)}</span></p>
              {quote.loans.map((l: any) => (
                <p key={l.loanNo} className="flex justify-between gap-3 text-sm text-muted">
                  <span>{l.loanNo}: {rs(l.principalPaise)} + {rs(l.interestPaise)} interest</span>
                  <span className="text-ink">{rs(l.principalPaise + l.interestPaise)}</span>
                </p>
              ))}
              <p className={`flex justify-between text-base font-medium ${quote.shortPaise > 0 ? 'text-danger' : 'text-success'}`}>
                <span>{quote.shortPaise > 0 ? 'They still owe' : 'You give them'}</span>
                <span>{rs(quote.shortPaise || quote.excessPaise)}</span>
              </p>
              <p className="text-xs text-muted">For your eyes: at today’s rate these are worth {rs(quote.marketValuePaise)}.</p>

              <label className="text-xs text-muted">
                {quote.excessPaise > 0 ? 'The money left over' : 'The shortfall'}
                <select className={field} value={difference} onChange={(e) => setForm({ ...form, difference: e.target.value })}>
                  {quote.excessPaise > 0 ? (
                    <>
                      <option value="PAY">Pay it to them</option>
                      <option value="ADVANCE">Keep as their advance (or for new jewellery)</option>
                    </>
                  ) : (
                    <>
                      <option value="COLLECT">Take it now</option>
                      <option value="UDHARI">Put on udhari</option>
                      <option value="WAIVE">Waive it</option>
                      {quote.restCount > 0 && <option value="KEEP_OPEN">Loan stays open on the other ornaments</option>}
                    </>
                  )}
                </select>
              </label>
              {(difference === 'PAY' || difference === 'COLLECT') && (
                <label className="text-xs text-muted">
                  By
                  <select className={field} value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value })}>
                    <option value="CASH">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="BANK">Bank</option>
                  </select>
                </label>
              )}
              {difference === 'PAY' && data.udhariRupees > 0 && (
                <label className={tick}>
                  <input type="checkbox" className="w-5 h-5" checked={form.clearUdhari} onChange={(e) => setForm({ ...form, clearUdhari: e.target.checked })} />
                  Take their udhari (₹{data.udhariRupees.toLocaleString('en-IN')}) out of this money
                </label>
              )}
            </section>
          )}

          <section className={box}>
            <h2 className="text-base font-medium text-ink">4. Consent</h2>
            <label className={tick}><input type="checkbox" className="w-5 h-5" checked={form.owns} onChange={(e) => setForm({ ...form, owns: e.target.checked })} />They declare the ornaments are their own and agree to sell</label>
            <label className={tick}><input type="checkbox" className="w-5 h-5" checked={form.adult} onChange={(e) => setForm({ ...form, adult: e.target.checked })} />The seller is 18 or over</label>
            <label className="text-xs text-muted">Witness<input className={field} value={form.witness} onChange={(e) => setForm({ ...form, witness: e.target.value })} /></label>
            <label className="text-xs text-muted">If a nominee or heir is selling, their name<input className={field} value={form.sellerName} onChange={(e) => setForm({ ...form, sellerName: e.target.value })} /></label>
            <label className="text-xs text-muted">Owner PIN (not needed if you are the owner)<input className={field} type="password" inputMode="numeric" autoComplete="off" value={form.pin} onChange={(e) => setForm({ ...form, pin: e.target.value })} /></label>
          </section>

          <button type="button" className="w-full min-h-[48px] rounded-xl bg-ink text-white text-base disabled:opacity-40" disabled={!quote || !form.owns || !form.adult || saving} onClick={save}>
            {saving ? 'Saving…' : 'Buy and close the loan'}
          </button>
        </>
      )}
    </div>
  );
}
