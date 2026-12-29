'use client';
// Implements: FR-INV-15 | Screen: S-223 | Doc: docs/plans/2026-12-29-part1-wholesaler-metal-billing-plan.md §8
import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

interface MetalRow {
  metal: 'GOLD' | 'SILVER';
  stockMg: number;
  oldMetalMg: number;
  karigarMg: number;
  advanceMg: number;
  owedMg: number;
  customerDepositMg: number;
  ordersMg: number;
  haveMg: number;
  giveMg: number;
  netMg: number;
  ratePerGram: number | null;
  valueRupees: number | null;
  effectOf100: number;
  heldForOthers: { girviMg: number; memoMg: number };
  vendors: Array<{ id: string; name: string; mg: number }>;
}
interface CloseSession {
  status: string;
  lines: { metal: string; bookFineWeightMg: number; physicalFineWeightMg: number | null; varianceMg: number | null }[];
}

const grams = (mg: number) => `${(mg / 1000).toFixed(3)} g`;
const money = (n: number) => `₹${Math.abs(n).toLocaleString('en-IN')}`;
const TRAYS = [
  { key: 'GOLD_999', label: 'Gold 999 bullion' },
  { key: 'GOLD_916', label: 'Gold 916 jewellery' },
  { key: 'GOLD_750', label: 'Gold 750 jewellery' },
  { key: 'SILVER_999', label: 'Silver 999' },
  { key: 'SILVER_925', label: 'Silver 925 jewellery' },
];

export default function MetalPositionPage() {
  const [metals, setMetals] = useState<MetalRow[] | null>(null);
  const [history, setHistory] = useState<Array<{ date: string; metal: string; netGrams: number }>>([]);
  const [session, setSession] = useState<CloseSession | null>(null);
  const [weighInputs, setWeighInputs] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'position' | 'weigh'>('position');

  const load = useCallback(async () => {
    try {
      const [position, today] = await Promise.all([
        fetch('/api/v1/metal-position', { credentials: 'include' }).then((r) => r.json()),
        fetch('/api/v1/metal-close/today', { credentials: 'include' }).then((r) => r.json()),
      ]);
      if (position.ok) {
        setMetals(position.data.metals);
        setHistory(position.data.history);
      } else setError(position.error || 'Could not load');
      if (today.ok) setSession(today.data ?? null);
    } catch {
      setError('No connection');
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const saveWeighment = async () => {
    setSaving(true);
    try {
      const lines = Object.entries(weighInputs)
        .filter(([, v]) => v !== '')
        .map(([key, val]) => {
          const [metal, purityPpt] = key.split('_');
          return { metal, purityPpt: parseInt(purityPpt, 10), physicalFineWeightMg: Math.round(parseFloat(val) * 1000) };
        });
      const res = await fetch('/api/v1/metal-close/weigh', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lines }),
      });

      const json = await res.json();
      if (json.ok) {
        setWeighInputs({});
        load();
        alert('Weighment recorded. Variance calculated.');
      } else {
        alert(json.error || 'Failed to save weighment');
      }
    } finally {
      setSaving(false);
    }
  };

  if (error) return <p role="alert" className="p-6 text-sm text-danger">{error}</p>;
  if (!metals) return <p className="p-10 text-center text-sm text-text-muted">Working out the position…</p>;

  const row = (label: string, mg: number, sign: '+' | '−', href?: string) => {
    const body = (
      <span className="flex justify-between gap-3 py-2 text-sm">
        <span className="text-ink">{label}</span>
        <span className="tabular-nums text-text-muted">{sign} {grams(mg)}</span>
      </span>
    );
    return <li key={label}>{href ? <Link href={href} className="block">{body}</Link> : body}</li>;
  };

  return (
    <div className="space-y-4 pb-24">
      <h1 className="text-2xl font-medium text-ink">Metal position</h1>
      <div role="tablist" className="flex gap-1 border-b border-hairline">
        {([['position', 'Position'], ['weigh', 'Tray weighing']] as const).map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
            className={`min-h-[44px] px-3 text-sm border-b-2 ${tab === key ? 'border-ink text-ink font-medium' : 'border-transparent text-text-muted'}`}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'position' && (
        <>
          <div className="grid lg:grid-cols-2 gap-3">
            {metals.map((m) => {
              const points = history.filter((h) => h.metal === m.metal);
              return (
                <section key={m.metal} className="rounded-xl border border-hairline p-4 space-y-3 min-w-0">
                  <h2 className="text-base font-medium text-ink">{m.metal === 'GOLD' ? 'Gold' : 'Silver'}</h2>
                  <p className="text-2xl font-medium text-ink tabular-nums">{m.netMg >= 0 ? '+' : '−'}{grams(Math.abs(m.netMg))}</p>
                  <p className="text-sm text-ink">
                    {m.netMg === 0
                      ? 'A rate move does not change your position.'
                      : `If the rate rises ₹100 a gram you ${m.netMg > 0 ? 'gain' : 'lose'} ${money(m.effectOf100)}; if it falls you ${m.netMg > 0 ? 'lose' : 'gain'} the same.`}
                  </p>
                  <p className="text-xs text-text-muted">
                    {m.valueRupees === null ? 'Enter today’s rate to see its value.' : `Value today ${m.valueRupees < 0 ? '−' : ''}${money(m.valueRupees)} at ${money(m.ratePerGram!)} a gram.`}
                  </p>
                  <div>
                    <h3 className="text-xs text-text-muted">What you have</h3>
                    <ul className="divide-y divide-hairline">
                      {row('Stock in hand', m.stockMg, '+', '/inventory')}
                      {row('Old metal', m.oldMetalMg, '+', '/old-gold')}
                      {row('With karigars', m.karigarMg, '+', '/orders/custom')}
                      {m.advanceMg > 0 && row('Paid ahead to wholesalers', m.advanceMg, '+', '/wholesalers')}
                    </ul>
                    <h3 className="text-xs text-text-muted mt-2">What you must give</h3>
                    <ul className="divide-y divide-hairline">
                      {row('Owed to wholesalers', m.owedMg, '−', '/wholesalers')}
                      {row('Customers’ metal with you', m.customerDepositMg, '−')}
                      {row('Orders at a fixed price', m.ordersMg, '−', '/orders/custom')}
                    </ul>
                  </div>
                  {m.vendors.length > 0 && (
                    <ul className="divide-y divide-hairline">
                      {m.vendors.map((v) => (
                        <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                          <span className="text-ink break-words">{v.name} · {grams(v.mg)}</span>
                          <Link href={`/wholesalers/${v.id}`} className="min-h-[44px] inline-flex items-center text-link">Cut rate</Link>
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className="text-xs text-text-muted rounded-lg bg-surface-2 p-2">
                    Not yours, not counted: girvi pledges {grams(m.heldForOthers.girviMg)}, memo goods {grams(m.heldForOthers.memoMg)}.
                  </p>
                  {points.length > 1 && (
                    <div className="h-40" aria-label="Net position over time">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={points}>
                          <CartesianGrid vertical={false} stroke="#e0e2e6" />
                          <XAxis dataKey="date" fontSize={11} tickFormatter={(d: string) => d.slice(8) + '/' + d.slice(5, 7)} />
                          <YAxis fontSize={11} width={48} />
                          <Tooltip formatter={(v) => [`${v} g`, 'Net']} />
                          <Line type="monotone" dataKey="netGrams" stroke="#181d26" strokeWidth={2} dot={false} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </>
      )}

      {tab === 'weigh' && (
        <section className="rounded-xl border border-hairline p-4 space-y-3">
          {session && session.lines.length > 0 ? (
            <ul className="divide-y divide-hairline">
              {session.lines.map((line, i) => {
                const variance = line.varianceMg ?? 0;
                return (
                  <li key={i} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                    <span className="text-ink">
                      {line.metal} · book {grams(line.bookFineWeightMg)}
                      {line.physicalFineWeightMg != null && ` · weighed ${grams(line.physicalFineWeightMg)}`}
                    </span>
                    <span className={Math.abs(variance) <= 20 ? 'text-success' : 'text-danger'}>{variance > 0 ? '+' : ''}{grams(variance)}</span>
                  </li>
                );
              })}
              <li className="py-2 text-xs text-text-muted">Today: {session.status.toLowerCase().replace(/_/g, ' ')}. A difference within 0.020 g is accepted.</li>
            </ul>
          ) : (
            <>
              <p className="text-sm text-text-muted">No weighing recorded today. Enter the fine grams on your scale.</p>
              <div className="grid sm:grid-cols-2 gap-2">
                {TRAYS.map(({ key, label }) => (
                  <label key={key} className="block text-xs text-text-muted space-y-1">
                    <span>{label} (g)</span>
                    <input type="number" step="0.001" min="0" value={weighInputs[key] ?? ''} onChange={(e) => setWeighInputs({ ...weighInputs, [key]: e.target.value })}
                      className="w-full min-h-[44px] px-3 rounded-xl border border-hairline bg-canvas text-base text-ink" />
                  </label>
                ))}
              </div>
              <button type="button" onClick={saveWeighment} disabled={saving || !Object.values(weighInputs).some(Boolean)}
                className="min-h-[48px] px-5 rounded-2xl bg-primary text-on-primary text-sm font-medium disabled:opacity-50">
                {saving ? 'Saving…' : 'Record weighing'}
              </button>
            </>
          )}
        </section>
      )}
    </div>
  );
}
