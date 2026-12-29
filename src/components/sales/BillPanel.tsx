// Implements: FR-SAL-09, FR-POS-10 | Screen: S-33 | Doc: docs/plans/2026-12-29-part7-sales-history.md §2.5, §2.6
// One bill opened beside the list, with return, exchange and cancel done step by step.
import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { InvoiceViewerModal } from '@/components/sales/InvoiceViewerModal';

const input = 'w-full min-h-[44px] px-3 rounded-xl border border-hairline bg-canvas text-base text-ink';
const button = 'min-h-[44px] px-4 rounded-2xl border border-hairline text-sm text-ink disabled:opacity-50';
const primary = 'min-h-[48px] px-5 rounded-2xl bg-primary text-on-primary text-sm font-medium disabled:opacity-50';
const money = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const date = (d: string) => d.slice(0, 10).split('-').reverse().join('/');
const words = (s: string) => s.toLowerCase().replace(/_/g, ' ');
const MODES = [['CASH', 'Cash'], ['UPI', 'UPI'], ['BANK', 'Bank'], ['CARD', 'Card']] as const;

export function BillPanel({ saleId, onClose, onChanged }: { saleId: string; onClose: () => void; onChanged: () => void }) {
  const [bill, setBill] = useState<any>(null);
  const [error, setError] = useState('');
  const [mode, setMode] = useState<'' | 'return' | 'exchange'>('');
  const [printing, setPrinting] = useState(false);
  const [busy, setBusy] = useState(false);

  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [refund, setRefund] = useState('');
  const [payMode, setPayMode] = useState('CASH');
  const [reason, setReason] = useState('');
  const [search, setSearch] = useState('');
  const [stock, setStock] = useState<any[]>([]);
  const [newItem, setNewItem] = useState<any>(null);
  const [newPrice, setNewPrice] = useState('');

  const load = useCallback(() => {
    fetch(`/api/v1/sales/${saleId}`, { credentials: 'include' })
      .then((r) => r.json())
      .then((j) => (j.ok ? setBill(j.data) : setError(j.error || 'Could not load')))
      .catch(() => setError('No connection'));
  }, [saleId]);
  useEffect(load, [load]);

  useEffect(() => {
    if (mode !== 'exchange' || !search.trim()) return setStock([]);
    const t = setTimeout(() => {
      fetch(`/api/v1/inventory?status=IN_STOCK&limit=20&search=${encodeURIComponent(search.trim())}`, { credentials: 'include' })
        .then((r) => r.json())
        .then((j) => setStock(j.data ?? []))
        .catch(() => setStock([]));
    }, 250);
    return () => clearTimeout(t);
  }, [search, mode]);

  const send = async (path: string, body: Record<string, unknown>) => {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/v1/sales/${bill.id}/${path}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!json.ok) return setError(json.error || 'Could not save.');
      setMode('');
      setChosen(new Set());
      setNewItem(null);
      load();
      onChanged();
    } catch {
      setError('No connection. Nothing was saved.');
    } finally {
      setBusy(false);
    }
  };

  const open = bill && !['CANCELLED', 'RETURNED'].includes(bill.status);
  const kept = bill?.items.filter((i: any) => !i.returned) ?? [];
  const picked = kept.filter((i: any) => chosen.has(i.id));
  // What was paid for the chosen pieces, their share of discount and tax included
  const allTotal = bill?.items.reduce((n: number, i: any) => n + i.totalRupees, 0) ?? 0;
  const worth = (list: any[]) => (allTotal > 0 ? Math.round((bill.totalRupees * list.reduce((n, i) => n + i.totalRupees, 0) * 100) / allTotal) / 100 : 0);

  const toggle = (id: string) =>
    setChosen((was) => {
      const next = mode === 'exchange' ? new Set<string>() : new Set(was);
      if (!was.has(id)) next.add(id);
      else next.delete(id);
      return next;
    });

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={onClose}>
      <aside className="w-full sm:w-[460px] h-full overflow-y-auto bg-canvas p-4 space-y-4" onClick={(e) => e.stopPropagation()} aria-label="Bill details">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xl font-medium text-ink">{bill?.invoiceNo ?? 'Bill'}</h2>
          <button type="button" className={button} onClick={onClose}>Close</button>
        </div>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        {!bill && !error && <p className="text-sm text-text-muted">Loading…</p>}

        {bill && (
          <>
            <p className="text-sm text-text-muted">
              {date(bill.date)} · {words(bill.status)} {bill.staff && `· by ${bill.staff}`}
            </p>
            <p className="text-sm text-ink">
              {bill.customer ? <Link href={`/customers/${bill.customer.id}`} className="text-link">{bill.customer.name}</Link> : 'Walk-in customer'}
              {bill.customer?.phone && ` · ${bill.customer.phone}`}
            </p>

            <ul className="divide-y divide-hairline">
              {bill.items.map((i: any) => (
                <li key={i.id} className={`py-2 flex items-start gap-3 ${i.returned ? 'opacity-50' : ''}`}>
                  {mode && !i.returned && (
                    <input type="checkbox" className="mt-1 h-5 w-5" checked={chosen.has(i.id)} onChange={() => toggle(i.id)} aria-label={`Choose ${i.name}`} />
                  )}
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="block text-ink break-words">{i.name}{i.returned && ' (returned)'}</span>
                    <span className="block text-xs text-text-muted">
                      {i.inventoryItemId ? <Link href={`/inventory/${i.inventoryItemId}`} className="text-link">{i.tagNo}</Link> : i.tagNo} · {i.purityPpt} · {i.netGrams.toFixed(3)} g
                      {i.costRupees !== null && ` · cost ${money(i.costRupees)}`}
                    </span>
                  </span>
                  <span className="text-sm text-ink tabular-nums">{money(i.totalRupees)}</span>
                </li>
              ))}
              {bill.serviceRupees > 0 && (
                <li className="py-2 flex justify-between text-sm text-ink">
                  <span>{bill.serviceNote || 'Repair / polish'}</span>
                  <span>{money(bill.serviceRupees)}</span>
                </li>
              )}
            </ul>

            <div className="rounded-xl bg-surface-2 p-3 text-sm text-ink space-y-1">
              {bill.discountRupees > 0 && <p className="flex justify-between"><span>Discount</span><span>{money(bill.discountRupees)}</span></p>}
              {bill.gstRupees > 0 && <p className="flex justify-between"><span>GST</span><span>{money(bill.gstRupees)}</span></p>}
              <p className="flex justify-between font-medium"><span>Total</span><span>{money(bill.totalRupees)}</span></p>
              {bill.payments.map((p: any) => (
                <p key={p.id} className="flex justify-between text-text-muted">
                  <span>{date(p.date)} · {p.direction === 'IN' ? 'received' : 'paid back'} {words(p.mode)}</span>
                  <span>{p.direction === 'IN' ? '' : '− '}{money(p.rupees)}</span>
                </p>
              ))}
              {bill.udhari && (
                <>
                  <p className="flex justify-between text-danger"><span>Udhari due ({bill.udhari.creditNo})</span><span>{money(bill.udhari.dueRupees)}</span></p>
                  {bill.udhari.receipts.map((r: any, n: number) => (
                    <p key={n} className="flex justify-between text-text-muted"><span>{date(r.date)} · udhari receipt {words(r.mode)}</span><span>{money(r.rupees)}</span></p>
                  ))}
                  <Link href="/credit" className="inline-flex min-h-[44px] items-center text-link">Take udhari payment</Link>
                </>
              )}
            </div>

            {!mode && (
              <div className="flex flex-wrap gap-2">
                <button type="button" className={primary} onClick={() => setPrinting(true)}>View and print</button>
                {open && <button type="button" className={button} onClick={() => setMode('return')}>Return</button>}
                {open && <button type="button" className={button} onClick={() => setMode('exchange')}>Exchange</button>}
                {open && (
                  <button
                    type="button"
                    className={`${button} text-danger`}
                    disabled={busy}
                    onClick={() => {
                      const why = window.prompt(`Cancel ${bill.invoiceNo}? The items go back to stock. Why is it cancelled?`);
                      if (why?.trim()) send('void', { reason: why.trim() });
                    }}
                  >
                    Cancel bill
                  </button>
                )}
              </div>
            )}

            {mode === 'return' && (
              <form
                className="space-y-2 rounded-xl border border-hairline p-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  send('return', { saleItemIds: [...chosen], refundRupees: Number(refund) || 0, paymentMethod: payMode, reason });
                }}
              >
                <p className="text-sm text-ink">
                  Tick the pieces coming back. {picked.length > 0 && <>They were billed at <strong>{money(worth(picked))}</strong>. Anything not refunded comes off the udhari on this bill.</>}
                </p>
                <label className="block text-xs text-text-muted">Refund now ₹<input type="number" step="0.01" min="0" className={input} value={refund} onChange={(e) => setRefund(e.target.value)} /></label>
                <label className="block text-xs text-text-muted">Refund by<select className={input} value={payMode} onChange={(e) => setPayMode(e.target.value)}>{MODES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
                <label className="block text-xs text-text-muted">Reason<input className={input} value={reason} onChange={(e) => setReason(e.target.value)} required /></label>
                <div className="flex gap-2">
                  <button className={primary} disabled={busy || picked.length === 0}>{busy ? 'Saving…' : 'Save return'}</button>
                  <button type="button" className={button} onClick={() => setMode('')}>Back</button>
                </div>
              </form>
            )}

            {mode === 'exchange' && (
              <form
                className="space-y-2 rounded-xl border border-hairline p-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  send('replace', {
                    saleItemId: picked[0].id,
                    newInventoryItemId: newItem.id,
                    creditValuationRupees: worth(picked),
                    newPriceRupees: Number(newPrice) || 0,
                    paymentMethod: payMode,
                    notes: reason,
                  });
                }}
              >
                <p className="text-sm text-ink">1. Tick the one piece coming back. 2. Find the new piece.</p>
                <input className={input} placeholder="Tag, name or HUID" aria-label="Find new piece" value={search} onChange={(e) => setSearch(e.target.value)} />
                <ul className="max-h-40 overflow-y-auto divide-y divide-hairline">
                  {stock.map((s) => (
                    <li key={s.id}>
                      <button type="button" className="w-full min-h-[44px] text-left text-sm text-ink" onClick={() => { setNewItem(s); setSearch(''); }}>
                        {s.tagNo} · {s.name} · {Number(s.netWeightGrams).toFixed(3)} g
                      </button>
                    </li>
                  ))}
                </ul>
                {newItem && <p className="text-sm text-ink">New piece: <strong>{newItem.tagNo} {newItem.name}</strong></p>}
                <label className="block text-xs text-text-muted">Its price ₹<input type="number" step="0.01" min="0" className={input} value={newPrice} onChange={(e) => setNewPrice(e.target.value)} required /></label>
                {newItem && picked.length === 1 && newPrice && (
                  <p className="text-sm text-ink">
                    {Number(newPrice) - worth(picked) >= 0 ? 'Customer pays ' : 'You pay back '}
                    <strong>{money(Math.abs(Number(newPrice) - worth(picked)))}</strong>
                  </p>
                )}
                <label className="block text-xs text-text-muted">By<select className={input} value={payMode} onChange={(e) => setPayMode(e.target.value)}>{MODES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
                <label className="block text-xs text-text-muted">Note<input className={input} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
                <div className="flex gap-2">
                  <button className={primary} disabled={busy || picked.length !== 1 || !newItem}>{busy ? 'Saving…' : 'Save exchange'}</button>
                  <button type="button" className={button} onClick={() => setMode('')}>Back</button>
                </div>
              </form>
            )}

            {bill.history.length > 0 && (
              <section>
                <h3 className="text-sm font-medium text-ink">History</h3>
                <ul className="text-xs text-text-muted">
                  {bill.history.map((h: any, n: number) => (
                    <li key={n} className="py-1">{date(h.at)} · {words(h.action)} {h.reason && `· ${h.reason}`}</li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </aside>
      {printing && bill && (
        <div onClick={(e) => e.stopPropagation()}>
          <InvoiceViewerModal saleId={bill.id} onClose={() => setPrinting(false)} />
        </div>
      )}
    </div>
  );
}
