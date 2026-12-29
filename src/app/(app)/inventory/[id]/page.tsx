'use client';
// Implements: FR-INV-13 | Screen: S-21 | Doc: docs/plans/2026-12-29-part5-inventory.md §2.3
import { HistoryLink } from '@/components/common/HistoryLink';
import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

const input = 'w-full min-h-[44px] px-3 rounded-xl border border-hairline bg-canvas text-base text-ink';
const button = 'min-h-[44px] px-4 rounded-2xl border border-hairline text-sm text-ink';
const money = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const words = (s: string) => s.toLowerCase().replace(/_/g, ' ');
const date = (d: string) => d.split('-').reverse().join('/');

export default function ItemPage({ params }: { params: { id: string } }) {
  const router = useRouter();
  const [item, setItem] = useState<any>(null);
  const [history, setHistory] = useState<any>(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState<Record<string, string> | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    Promise.all(
      [`/api/v1/inventory/${params.id}`, `/api/v1/inventory/${params.id}/history`].map((u) => fetch(u, { credentials: 'include' }).then((r) => r.json())),
    )
      .then(([one, story]) => {
        if (story.ok) setHistory(story.data);
        if (one.ok) setItem(one.data);
        else if (!story.ok) setError(one.error || 'Item not found');
      })
      .catch(() => setError('No connection'));
  }, [params.id]);
  useEffect(load, [load]);

  if (error) return <p role="alert" className="p-6 text-sm text-danger">{error}</p>;
  if (!history) return <p className="p-10 text-center text-sm text-text-muted">Loading…</p>;

  const edit = () =>
    setForm({
      name: item.name,
      category: item.category,
      grossWeightGrams: String(item.grossWeightGrams),
      stoneWeightGrams: String(item.stoneWeightGrams),
      purityPpt: String(item.purityPpt),
      makingValueRupees: String(item.makingValueRupees),
      huid: item.huid ?? '',
      reason: '',
    });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await fetch(`/api/v1/inventory/${params.id}`, {
      method: 'PUT',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    });
    const json = await res.json();
    setSaving(false);
    if (!json.ok) return alert(json.error);
    setForm(null);
    load();
  };

  const remove = async () => {
    if (!confirm('Delete this item for good?')) return;
    const res = await fetch(`/api/v1/inventory/${params.id}`, { method: 'DELETE', credentials: 'include' });
    const json = await res.json();
    if (!json.ok) return alert(json.error);
    router.push('/inventory');
  };

  const last = history.movements[history.movements.length - 1];
  const field = (label: string, key: string, type = 'text') => (
    <label className="block text-xs text-text-muted space-y-1">
      <span>{label}</span>
      <input type={type} step="any" className={input} value={form![key]} onChange={(e) => setForm({ ...form!, [key]: e.target.value })} />
    </label>
  );

  return (
    <div className="space-y-4 pb-24">
      <Link href="/inventory" className="inline-flex min-h-[44px] items-center text-sm text-link">← Stock</Link>
      <header className="flex flex-wrap items-start gap-3">
        {item?.photoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={item.photoUrl} alt="" className="w-24 h-24 rounded-xl object-cover border border-hairline" />
        )}
        <div className="min-w-0">
          <h1 className="text-2xl font-medium text-ink break-words">{item?.name ?? last?.reason ?? 'Removed item'}</h1>
          <HistoryLink recordId={params.id} />
          {item && (
            <p className="text-sm text-text-muted">
              {item.tagNo} · {words(item.metal)} {item.purityPpt} · {words(item.status)}
              {item.huid && ` · HUID ${item.huid}`}
            </p>
          )}
        </div>
      </header>

      {item && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {[
            ['Gross', `${Number(item.grossWeightGrams).toFixed(3)} g`],
            ['Stone', `${Number(item.stoneWeightGrams).toFixed(3)} g`],
            ['Net', `${Number(item.netWeightGrams).toFixed(3)} g`],
            ['Pieces', String(item.quantity ?? 1)],
          ].map(([label, value]) => (
            <div key={label} className="bg-surface-2 rounded-xl p-3">
              <span className="block text-xs text-text-muted">{label}</span>
              <span className="block text-lg font-medium text-ink tabular-nums">{value}</span>
            </div>
          ))}
        </div>
      )}

      {item && !form && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} onClick={edit}>Correct item</button>
          <Link href="/barcode" className={`${button} inline-flex items-center`}>Print tag</Link>
          <button type="button" className={`${button} text-danger`} onClick={remove}>Delete</button>
        </div>
      )}
      {form && (
        <form onSubmit={save} className="rounded-xl border border-hairline p-3 grid grid-cols-2 sm:grid-cols-4 gap-2">
          {field('Name', 'name')}
          {field('Category', 'category')}
          {field('Gross weight (g)', 'grossWeightGrams', 'number')}
          {field('Stone weight (g)', 'stoneWeightGrams', 'number')}
          {field('Purity', 'purityPpt', 'number')}
          {field('Making you charge ₹', 'makingValueRupees', 'number')}
          {field('HUID', 'huid')}
          {field('Reason (for weight or purity)', 'reason')}
          <button disabled={saving} className="min-h-[48px] px-5 rounded-2xl bg-primary text-on-primary text-sm font-medium disabled:opacity-50">{saving ? 'Saving…' : 'Save'}</button>
          <button type="button" className={button} onClick={() => setForm(null)}>Cancel</button>
        </form>
      )}

      {history.source && (
        <p className="text-sm text-ink">
          Came from <Link className="text-link" href={`/wholesalers/${history.source.vendorId}`}>{history.source.vendor}</Link> on {history.source.billNo} ({date(history.source.date)}), {history.source.owedGrams.toFixed(3)} g owed for it.
        </p>
      )}

      {history.sales.length > 0 && (
        <section>
          <h2 className="text-base font-medium text-ink">Bills</h2>
          <ul className="divide-y divide-hairline">
            {history.sales.map((s: any) => (
              <li key={s.invoiceNo + s.netGrams} className="py-2 text-sm">
                <Link className="text-link" href={`/sales?search=${s.invoiceNo}`}>{s.invoiceNo}</Link> · {date(s.date)} · {s.customer} · {money(s.soldRupees)}
                {s.status !== 'COMPLETED' && ` · ${words(s.status)}`}
                {s.costRupees !== null && <span className="block text-xs text-text-muted">Cost {money(s.costRupees)} · profit {money(s.profitRupees)} (before bill-level discount and tax)</span>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2 className="text-base font-medium text-ink">History</h2>
        <ul className="divide-y divide-hairline">
          {history.movements.map((m: any) => (
            <li key={m.id} className="py-2 text-sm text-ink">
              {date(m.date)} · {words(m.type)} · {m.pieces > 0 ? '+' : ''}{m.pieces} pcs · {m.netGrams > 0 ? '+' : ''}{m.netGrams.toFixed(3)} g
              <span className="block text-xs text-text-muted">{[m.by, m.reason].filter(Boolean).join(' · ')}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
