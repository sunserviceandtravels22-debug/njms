// Implements: FR-HOM-05 | Screen: S-02 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §10.7
// On the dashboard: the five most urgent, then the four groups.
'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { LEVEL_WORDS, type Level } from '@/domain/work/work';

export function WorkSummary() {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/v1/work?view=brief', { credentials: 'include' })
      .then((r) => r.json())
      .then((j) => (j.ok ? setData(j.data) : setError(j.error)))
      .catch(() => setError('No connection'));
  }, []);

  if (error) return <p role="alert" className="text-sm text-danger">{error}</p>;
  if (!data) return <p className="text-sm text-muted">Reading what needs you…</p>;

  return (
    <section className="rounded-xl border border-hairline p-3 space-y-2 min-w-0">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-medium text-ink">Needs you ({data.urgent} now or today)</h2>
        <Link href="/alerts" className="min-h-[44px] inline-flex items-center text-sm text-link">See all</Link>
      </div>
      {data.failed.length > 0 && <p className="text-sm text-danger">Could not check: {data.failed.join(', ')}</p>}
      {data.top.length === 0 && <p className="text-sm text-muted">Nothing is waiting.</p>}
      <ul className="divide-y divide-hairline">
        {data.top.map((i: any) => (
          <li key={i.key}>
            <Link href={i.href} className="min-h-[52px] py-1 flex flex-col justify-center">
              <span className="text-sm text-ink break-words">
                <span className={`text-xs mr-2 ${i.level === 'NOW' ? 'text-danger font-medium' : 'text-muted'}`}>{LEVEL_WORDS[i.level as Level]}</span>
                {i.title}
              </span>
              <span className="text-xs text-muted break-words">{i.why}</span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {data.tiles.map((t: any) => (
          <Link key={t.group} href={`/alerts?group=${t.group}`} className="rounded-xl bg-surface-2 p-3">
            <span className="block text-xs text-muted">{t.label}</span>
            <span className="block text-lg font-medium text-ink">{t.count}</span>
            {t.amountPaise > 0 && <span className="block text-xs text-muted">₹{Math.round(t.amountPaise / 100).toLocaleString('en-IN')}</span>}
          </Link>
        ))}
      </div>
    </section>
  );
}
