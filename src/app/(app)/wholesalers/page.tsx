'use client';
// Implements: FR-PUR-03 | Screen: S-24 | Doc: docs/plans/2026-12-29-part1-wholesaler-metal-billing-plan.md §5
import React, { useEffect, useState } from 'react';
import Link from 'next/link';

interface Row {
  id: string;
  name: string;
  phone: string | null;
  city: string | null;
  goldGrams: number;
  silverGrams: number;
  rupees: number;
}

const money = (n: number) => `₹${Math.abs(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const weight = (n: number) => `${Math.abs(n).toFixed(3)} g`;
const FILTERS = [
  ['all', 'All'],
  ['grams', 'Owe grams'],
  ['money', 'Owe money'],
  ['advance', 'Advance paid'],
] as const;

export default function WholesalersPage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>('all');

  useEffect(() => {
    fetch('/api/v1/wholesalers', { credentials: 'include' })
      .then((r) => r.json())
      .then((json) => {
        if (!json.ok) return setError(json.error || 'Could not load');
        setRows(json.data);
        setProblems(json.problems ?? []);
      })
      .catch(() => setError('No connection'));
  }, []);

  const shown = (rows ?? []).filter((r) => {
    if (filter === 'grams') return r.goldGrams > 0 || r.silverGrams > 0;
    if (filter === 'money') return r.rupees > 0;
    if (filter === 'advance') return r.goldGrams < 0 || r.silverGrams < 0 || r.rupees < 0;
    return true;
  });
  const total = (pick: (r: Row) => number) => (rows ?? []).reduce((n, r) => n + Math.max(0, pick(r)), 0);

  return (
    <div className="space-y-4 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-medium text-ink">Wholesalers</h1>
        <Link href="/partners" className="min-h-[44px] inline-flex items-center px-4 rounded-2xl border border-hairline text-sm text-ink">
          Add or edit wholesaler
        </Link>
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {problems.length > 0 && (
        <div role="alert" className="rounded-xl border border-danger p-3 text-sm text-danger">
          {problems.map((p) => <p key={p}>{p}</p>)}
        </div>
      )}

      <div className="grid grid-cols-3 gap-2">
        {[
          ['Gold owed', weight(total((r) => r.goldGrams))],
          ['Silver owed', weight(total((r) => r.silverGrams))],
          ['Rupees owed', money(total((r) => r.rupees))],
        ].map(([label, value]) => (
          <div key={label} className="bg-surface-2 rounded-xl p-3 min-w-0">
            <span className="block text-xs text-text-muted">{label}</span>
            <span className="block text-base sm:text-xl font-medium text-ink tabular-nums break-words">{value}</span>
          </div>
        ))}
      </div>

      <div className="flex gap-2 overflow-x-auto">
        {FILTERS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            aria-pressed={filter === key}
            className={`min-h-[44px] shrink-0 px-4 rounded-full border text-sm ${filter === key ? 'bg-primary text-on-primary border-primary' : 'border-hairline text-ink'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {rows === null && !error ? (
        <p className="text-sm text-text-muted">Loading…</p>
      ) : shown.length === 0 ? (
        <p className="py-6 text-center text-sm text-text-muted">
          {rows?.length ? 'No wholesaler matches this filter.' : 'Add your wholesaler first, then receive goods from them.'}
        </p>
      ) : (
        <ul className="divide-y divide-hairline">
          {shown.map((r) => (
            <li key={r.id}>
              <Link href={`/wholesalers/${r.id}`} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-ink break-words">{r.name}</span>
                  <span className="block text-xs text-text-muted">{[r.city, r.phone].filter(Boolean).join(' · ')}</span>
                </span>
                <span className="text-right text-sm tabular-nums text-ink">
                  <span className="block">
                    {r.goldGrams !== 0 && `Gold ${weight(r.goldGrams)}${r.goldGrams < 0 ? ' advance' : ''}`}
                    {r.silverGrams !== 0 && ` Silver ${weight(r.silverGrams)}${r.silverGrams < 0 ? ' advance' : ''}`}
                  </span>
                  <span className="block font-medium">{money(r.rupees)}{r.rupees < 0 ? ' advance' : ''}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
