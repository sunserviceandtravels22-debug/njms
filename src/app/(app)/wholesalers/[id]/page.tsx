'use client';
// Implements: FR-PUR-01..09 | Screen: S-25 | Doc: docs/plans/2026-12-29-part1-wholesaler-metal-billing-plan.md §5
import { printDocument } from '@/lib/print';
import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AdjustForm, CutForm, PayForm, ReceiveForm, send } from '@/components/wholesalers/WholesalerForms';

const TABS = [
  ['statement', 'Statement'],
  ['receive', 'Receive goods'],
  ['cut', 'Cut rate'],
  ['pay', 'Pay'],
  ['bills', 'Bills and items'],
  ['adjust', 'Adjust'],
] as const;
type Tab = (typeof TABS)[number][0];

const WORDS: Record<string, string> = {
  OPENING: 'Starting balance',
  BILL: 'Goods received',
  CUT: 'Rate cut',
  PAY_MONEY: 'Paid money',
  PAY_METAL: 'Gave metal',
  RETURN: 'Goods returned',
  ADJUST: 'Adjustment',
  CHARGE: 'Memo goods',
  REVERSAL: 'Reversal',
};

const money = (n: number) => `₹${Math.abs(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const date = (d: string) => d.split('-').reverse().join('/');

export default function WholesalerPage({ params }: { params: { id: string } }) {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('statement');

  const load = useCallback(() => {
    fetch(`/api/v1/wholesalers/${params.id}/statement`, { credentials: 'include' })
      .then((r) => r.json())
      .then((json) => (json.ok ? setData(json.data) : setError(json.error || 'Could not load')))
      .catch(() => setError('No connection'));
  }, [params.id]);
  useEffect(load, [load]);

  if (error) return <p role="alert" className="p-6 text-sm text-danger">{error}</p>;
  if (!data) return <p className="p-10 text-center text-sm text-text-muted">Loading…</p>;

  const { partner, balance, entries, bills } = data;
  const saved = () => {
    load();
    setTab('statement');
  };
  const forms = { partner, balance, onSaved: saved };
  const uncovered = bills.flatMap((b: any) => b.lines).filter((l: any) => l.uncoveredGrams > 0);

  const reverse = async (entry: any) => {
    const reason = window.prompt(`Reverse "${WORDS[entry.type]}" of ${date(entry.date)}. Why?`);
    if (!reason?.trim()) return;
    const problem = await send(`/api/v1/wholesalers/entries/${entry.id}/reverse`, { reason }, `rev-${entry.id}`);
    if (problem) alert(problem);
    load();
  };

  const takeBack = async (line: any) => {
    if (!window.confirm(`Return "${line.name}" (${line.tagNo}) to ${partner.name}?`)) return;
    let rate = '';
    if (line.openGrams < line.owedGrams) {
      rate = window.prompt(`${(line.owedGrams - line.openGrams).toFixed(3)} g is already cut or paid. Rate they take it back at, ₹/g?`) ?? '';
      if (!rate) return;
    }
    const problem = await send(`/api/v1/wholesalers/${partner.id}/returns`, { billLineId: line.id, rate }, `ret-${line.id}`);
    if (problem) alert(problem);
    load();
  };

  return (
    <div className="space-y-4 pb-24">
      <Link href="/wholesalers" className="inline-flex min-h-[44px] items-center text-sm text-link">← Wholesalers</Link>
      <header>
        <h1 className="text-2xl font-medium text-ink break-words">{partner.name}</h1>
        <p className="text-sm text-text-muted">{[partner.city, partner.phone].filter(Boolean).join(' · ')}</p>
      </header>

      <div className="grid grid-cols-3 gap-2">
        {[
          ['Gold', balance.goldGrams, `${Math.abs(balance.goldGrams).toFixed(3)} g`],
          ['Silver', balance.silverGrams, `${Math.abs(balance.silverGrams).toFixed(3)} g`],
          ['Rupees', balance.rupees, money(balance.rupees)],
        ].map(([label, n, value]) => (
          <div key={label as string} className="bg-surface-2 rounded-xl p-3 min-w-0">
            <span className="block text-xs text-text-muted">{label} {(n as number) < 0 ? 'paid in advance' : 'you owe'}</span>
            <span className="block text-base sm:text-xl font-medium text-ink tabular-nums break-words">{value}</span>
          </div>
        ))}
      </div>

      {uncovered.length > 0 && (
        <div className="rounded-xl border border-hairline p-3 text-sm text-ink">
          <p>
            Sold but not yet cut or paid: <strong>{uncovered.reduce((n: number, l: any) => n + l.uncoveredGrams, 0).toFixed(3)} g</strong> on {uncovered.length} item(s).
          </p>
          <button type="button" className="min-h-[44px] text-link" onClick={() => setTab('cut')}>Record a cut</button>
        </div>
      )}

      <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-hairline">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`min-h-[44px] shrink-0 px-3 text-sm border-b-2 ${tab === key ? 'border-ink text-ink font-medium' : 'border-transparent text-text-muted'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'receive' && <ReceiveForm {...forms} />}
      {tab === 'cut' && <CutForm {...forms} />}
      {tab === 'pay' && <PayForm {...forms} />}
      {tab === 'adjust' && <AdjustForm {...forms} />}

      {tab === 'statement' && (
        <>
          <button type="button" onClick={() => printDocument(`Account ${partner.name}`)} className="min-h-[44px] px-4 rounded-2xl border border-hairline text-sm text-ink print:hidden">
            Print statement
          </button>
          <ul data-print-area className="divide-y divide-hairline">
            {entries.length === 0 && <li className="py-6 text-center text-sm text-text-muted">No entries yet. Start with their balance under Adjust, or receive goods.</li>}
            {entries.map((e: any) => (
              <li key={e.id} className={`py-3 flex flex-wrap items-start justify-between gap-2 ${e.reversed || e.type === 'REVERSAL' ? 'opacity-60' : ''}`}>
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-ink">
                    {WORDS[e.type]} {e.reversed && '(reversed)'}
                  </span>
                  <span className="block text-xs text-text-muted break-words">
                    {date(e.date)}
                    {e.grams !== 0 && ` · ${e.grams > 0 ? '+' : '−'}${Math.abs(e.grams).toFixed(3)} g ${e.metal?.toLowerCase()}`}
                    {e.givenGrams > 0 && e.grams === 0 && ` · ${e.givenGrams.toFixed(3)} g given`}
                    {e.rupees !== 0 && ` · ${e.rupees > 0 ? '+' : '−'}${money(e.rupees)}`}
                    {e.rate && ` · at ${money(e.rate)}/g`}
                    {e.note && ` · ${e.note}`}
                  </span>
                </span>
                <span className="text-right text-xs tabular-nums text-ink">
                  <span className="block">{e.goldBalance.toFixed(3)} g gold · {e.silverBalance.toFixed(3)} g silver</span>
                  <span className="block font-medium">{money(e.rupeeBalance)}{e.rupeeBalance < 0 ? ' advance' : ''}</span>
                  {e.canReverse && (
                    <button type="button" onClick={() => reverse(e)} className="min-h-[44px] text-link print:hidden">Reverse</button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      {tab === 'bills' && (
        <div className="space-y-3">
          {bills.length === 0 && <p className="py-6 text-center text-sm text-text-muted">No bills yet.</p>}
          {bills.map((b: any) => (
            <section key={b.id} className="rounded-xl border border-hairline p-3">
              <h2 className="text-sm font-medium text-ink">
                {b.billNo} · {date(b.date)} {b.vendorBillNo && `· their ${b.vendorBillNo}`}
              </h2>
              <ul className="divide-y divide-hairline">
                {b.lines.map((l: any) => (
                  <li key={l.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="min-w-0">
                      <span className="block text-ink break-words">{l.name} · {l.tagNo}</span>
                      <span className="block text-xs text-text-muted">
                        {l.netGrams.toFixed(3)} g net · owed {l.owedGrams.toFixed(3)} g · open {l.openGrams.toFixed(3)} g · {l.status.toLowerCase().replace(/_/g, ' ')}
                        {l.uncoveredGrams > 0 && ` · sold, not covered ${l.uncoveredGrams.toFixed(3)} g`}
                      </span>
                    </span>
                    {['IN_STOCK', 'ON_TRAY', 'ON_HOLD', 'DAMAGED'].includes(l.status) && (
                      <button type="button" onClick={() => takeBack(l)} className="min-h-[44px] px-3 rounded-2xl border border-hairline text-ink">Return</button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
