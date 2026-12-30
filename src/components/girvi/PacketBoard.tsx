'use client';
// Implements: FR-VGR-03 | Screen: S-55 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §8
import React, { useEffect, useState } from 'react';

type Filter = 'US' | 'VENDOR' | 'WAITING' | 'SEND' | 'ALL';
const money = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

export default function PacketBoard() {
  const [rows, setRows] = useState<any[] | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<Filter>('VENDOR');

  useEffect(() => {
    fetch('/api/v1/repledge/packets', { credentials: 'include' })
      .then((r) => r.json())
      .then((json) => (json.ok ? setRows(json.data) : setError(json.error || 'Could not load packets')))
      .catch(() => setError('No connection'));
  }, []);

  if (error) return <p className="text-sm text-danger">{error}</p>;
  if (!rows) return <p className="p-6 text-center text-sm text-text-muted">Loading packets…</p>;

  const match: Record<Filter, (r: any) => boolean> = {
    US: (r) => !r.vendor,
    VENDOR: (r) => Boolean(r.vendor),
    WAITING: (r) => Boolean(r.recall && r.recall !== 'RELEASED'),
    // Worth sending: agreed, with us, and not due within a month
    SEND: (r) => !r.vendor && r.consent && (!r.dueDate || Date.parse(r.dueDate) > Date.now() + 30 * 86_400_000),
    ALL: () => true,
  };
  const labels: Record<Filter, string> = { US: 'With us', VENDOR: 'With vendor', WAITING: 'Waiting to come back', SEND: 'Good to send', ALL: 'All' };
  // Best first: well covered, and earning the most
  const shown = rows.filter(match[filter]).sort((a, b) => (filter === 'SEND' ? (a.customerLtvPct ?? 100) - (b.customerLtvPct ?? 100) || b.customerRatePct - a.customerRatePct : 0));
  const out = rows.filter(match.VENDOR);
  const sum = (list: any[], key: string) => list.reduce((n, r) => n + r[key], 0);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {[
          ['Packets with vendors', String(out.length)],
          ['Taken from vendors', money(sum(out, 'vendorRupees'))],
          ['Lent on those packets', money(sum(out, 'customerRupees'))],
          ['Interest kept per month', money(sum(out, 'monthlySpreadRupees'))],
        ].map(([label, value]) => (
          <div key={label} className="bg-surface-2 rounded-xl p-3">
            <span className="block text-xs text-text-muted">{label}</span>
            <span className="block text-lg font-medium text-ink tabular-nums">{value}</span>
          </div>
        ))}
      </div>

      <div className="flex gap-1 overflow-x-auto" role="tablist" aria-label="Packets">
        {(Object.keys(labels) as Filter[]).map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={filter === key}
            onClick={() => setFilter(key)}
            className={`min-h-[44px] shrink-0 px-4 rounded-md text-sm font-medium ${filter === key ? 'bg-primary text-on-primary' : 'border border-hairline text-ink'}`}
          >
            {labels[key]} ({rows.filter(match[key]).length})
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <p className="border border-dashed border-hairline rounded-xl p-8 text-center text-sm text-text-muted">No packets here.</p>
      ) : (
        <ul className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {shown.map((r) => {
            const over = (r.ratioPct ?? 0) > 100;
            return (
              <li key={r.girviId} className="border border-hairline rounded-xl p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="block text-base font-medium text-ink break-words">{r.customer}</span>
                    <span className="block text-sm text-text-muted">{r.loanNo} · {r.weightGrams.toFixed(3)} g</span>
                  </div>
                  <span className="shrink-0 rounded-full border border-current px-2.5 py-0.5 text-xs font-medium text-ink">
                    {r.vendor ? (r.recall && r.recall !== 'RELEASED' ? '⏱ Recalled' : '↗ With vendor') : '🔒 With us'}
                  </span>
                </div>
                {r.vendor && r.ratioPct !== null && (
                  <div>
                    <div className="flex justify-between text-xs text-text-muted">
                      <span>Vendor amount against customer loan</span>
                      <span className={over ? 'text-danger font-medium' : 'text-success font-medium'}>{over ? '⚠' : '✓'} {r.ratioPct}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-surface-2 overflow-hidden" role="img" aria-label={`Ratio ${r.ratioPct} percent`}>
                      <div className={`h-full ${over ? 'bg-danger' : 'bg-success'}`} style={{ width: `${Math.min(100, r.ratioPct)}%` }} />
                    </div>
                  </div>
                )}
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
                  <dt className="text-text-muted">Customer loan</dt>
                  <dd className="text-right tabular-nums">{money(r.customerRupees)} @ {r.customerRatePct}%</dd>
                  <dt className="text-text-muted">Customer owes today</dt>
                  <dd className="text-right tabular-nums">{money(r.customerDueRupees)}</dd>
                  <dt className="text-text-muted">Metal value today</dt>
                  <dd className="text-right tabular-nums">{money(r.valueRupees)} ({r.customerLtvPct ?? '–'}% lent)</dd>
                  {r.vendor && (
                    <>
                      <dt className="text-text-muted">{r.vendor}</dt>
                      <dd className="text-right tabular-nums">{money(r.vendorRupees)} @ {r.vendorRatePct}%</dd>
                      <dt className="text-text-muted">Kept per month</dt>
                      <dd className="text-right tabular-nums">{money(r.monthlySpreadRupees)}</dd>
                      <dt className="text-text-muted">Days with vendor</dt>
                      <dd className="text-right tabular-nums">{r.daysWithVendor}</dd>
                      <dt className="text-text-muted">Earned since it went</dt>
                      <dd className="text-right tabular-nums">{money(r.earnedRupees)}</dd>
                      <dt className="text-ink font-medium">To get it back</dt>
                      <dd className="text-right tabular-nums text-ink font-medium">{money(r.payOffRupees)}</dd>
                    </>
                  )}
                </dl>
                {r.warnings.length > 0 && <p className="text-xs text-danger">⚠ {r.warnings.join(' · ')}</p>}
                {!r.consent && !r.vendor && <p className="text-xs text-muted">The customer did not agree to a financier.</p>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
