// Implements: FR-HOM-05 | Screen: S-05 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §10.6
// The whole list: by group, by customer, or one at a time for calling.
'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { LEVEL_WORDS, type Level } from '@/domain/work/work';

const rs = (paise: number) => `₹${Math.round(paise / 100).toLocaleString('en-IN')}`;
const button = 'min-h-[44px] px-3 rounded-xl border border-hairline text-sm text-ink disabled:opacity-40';
const field = 'min-h-[44px] px-3 rounded-xl border border-hairline bg-canvas text-base text-ink';
const TONE: Record<Level, string> = { NOW: 'bg-danger text-white', TODAY: 'bg-amber-500 text-white', SOON: 'bg-surface-2 text-ink', TIDY: 'bg-surface-2 text-muted' };
const VIEWS = [
  ['open', 'To do'],
  ['stuck', 'Stuck'],
  ['later', 'Later and promised'],
  ['dismissed', 'Dismissed'],
] as const;
const OUTCOMES = [
  ['PAID', 'Paid'],
  ['PROMISED', 'Promised'],
  ['ASKED_TIME', 'Asked for time'],
  ['NO_ANSWER', 'No answer'],
  ['WRONG_NUMBER', 'Wrong number'],
  ['DISPUTES', 'Disputes it'],
] as const;

const tel = (phone?: string | null) => phone?.replace(/\D/g, '').slice(-10) ?? '';
const tomorrow = () => new Date(Date.now() + 86_400_000 + 5.5 * 3_600_000).toISOString().slice(0, 10);

async function act(body: Record<string, unknown>) {
  const res = await fetch('/api/v1/work', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const json = await res.json();
  if (!json.ok) alert(json.error);
  return json.ok as boolean;
}

export function WorkList() {
  const [view, setView] = useState('open');
  const [group, setGroup] = useState('');
  const [rule, setRule] = useState('');
  const [by, setBy] = useState<'item' | 'customer'>('item');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [calling, setCalling] = useState<number | null>(null);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get('view')) setView(q.get('view')!);
    if (q.get('group')) setGroup(q.get('group')!);
  }, []);

  const load = useCallback(async () => {
    try {
      const q = new URLSearchParams({ view, group, rule, q: search, sort, page: String(page), by: calling !== null ? 'customer' : by });
      const json = await (await fetch(`/api/v1/work?${q}`, { credentials: 'include' })).json();
      if (json.ok) {
        setData(json.data);
        setError('');
      } else setError(json.error);
    } catch {
      setError('No connection: this is the last list loaded');
    }
  }, [view, group, rule, search, sort, page, by, calling !== null]);

  useEffect(() => {
    const timer = setTimeout(load, 250);
    return () => clearTimeout(timer);
  }, [load]);

  const reset = (fn: () => void) => () => {
    fn();
    setPage(1);
    setPicked([]);
  };
  const done = async (body: Record<string, unknown>) => {
    if (await act(body)) {
      setPicked([]);
      await load();
    }
  };
  const later = (keys: string[]) => {
    const until = window.prompt('Show again on (yyyy-mm-dd)', tomorrow());
    if (until) done({ action: 'later', keys, until });
  };
  const dismiss = (keys: string[]) => {
    const reason = window.prompt('Why dismiss it? It returns if the figures change.');
    if (reason?.trim()) done({ action: 'dismiss', keys, reason });
  };
  const outcome = (keys: string[], value: string) => {
    if (value === 'PROMISED') {
      const promiseDate = window.prompt('Promised by (yyyy-mm-dd)', tomorrow());
      if (!promiseDate) return;
      return done({ action: 'outcome', keys, outcome: value, promiseDate, promiseRupees: window.prompt('How much? (empty for all)') || undefined });
    }
    return done({ action: 'outcome', keys, outcome: value, note: window.prompt('Note (optional)') || undefined });
  };

  const row = (i: any) => (
    <li key={i.key} className="py-2 flex gap-3 items-start">
      <input type="checkbox" className="w-5 h-5 mt-3 shrink-0" aria-label={`Select ${i.title}`} checked={picked.includes(i.key)} onChange={() => setPicked(picked.includes(i.key) ? picked.filter((k) => k !== i.key) : [...picked, i.key])} />
      <div className="min-w-0 flex-1">
        <p className="text-sm text-ink break-words">
          <span className={`text-xs rounded px-1.5 py-0.5 mr-2 ${TONE[i.level as Level]}`}>{LEVEL_WORDS[i.level as Level]}</span>
          {i.title}
        </p>
        <p className="text-xs text-muted break-words">
          {i.why}
          {i.next ? ` · next: ${i.next}` : ''}
          {i.handler ? ` · ${i.handler} is on it` : ''}
          {i.lastContact ? ` · last contact ${i.lastContact.split('-').reverse().join('/')}` : ''}
          {i.note ? ` · ${i.note}` : ''}
          {i.customerName && !tel(i.phone) ? ' · no phone number' : ''}
        </p>
        <div className="flex flex-wrap gap-2 pt-1">
          <Link href={i.href} className={`${button} inline-flex items-center`}>Open</Link>
          {tel(i.phone) && (
            <>
              <a href={`tel:${tel(i.phone)}`} className={`${button} inline-flex items-center`}>Call</a>
              <a href={`https://wa.me/91${tel(i.phone)}`} target="_blank" rel="noopener noreferrer" className={`${button} inline-flex items-center`} onClick={() => act({ action: 'outcome', keys: [i.key], outcome: 'MESSAGED' })}>WhatsApp</a>
              <select className={button} value="" aria-label="What happened" onChange={(e) => e.target.value && outcome([i.key], e.target.value)}>
                <option value="">What happened…</option>
                {OUTCOMES.map(([k, l]) => (
                  <option key={k} value={k}>{l}</option>
                ))}
              </select>
            </>
          )}
          {view === 'open' || view === 'stuck' ? (
            <>
              <button type="button" className={button} onClick={() => done({ action: 'handle', keys: [i.key], release: Boolean(i.handler) })}>{i.handler ? 'Release' : 'I’ll do it'}</button>
              <button type="button" className={button} onClick={() => later([i.key])}>Later</button>
              <button type="button" className={button} onClick={() => dismiss([i.key])}>Dismiss</button>
            </>
          ) : (
            <button type="button" className={button} onClick={() => done({ action: 'reopen', keys: [i.key] })}>Bring back</button>
          )}
        </div>
      </div>
    </li>
  );

  if (calling !== null && data) {
    const person = data.customers[calling];
    return (
      <div className="max-w-xl mx-auto space-y-3 pb-24">
        <button type="button" className={button} onClick={() => setCalling(null)}>Stop calling</button>
        {!person ? (
          <p className="text-sm text-muted">No more customers on this page.</p>
        ) : (
          <section className="rounded-2xl border border-hairline p-4 space-y-3">
            <p className="text-xs text-muted">{calling + 1} of {data.customers.length}</p>
            <h2 className="text-xl font-medium text-ink">{person.name}</h2>
            <ul className="divide-y divide-hairline">{person.items.map(row)}</ul>
            <div className="flex gap-2">
              {tel(person.phone) && <a href={`tel:${tel(person.phone)}`} className="flex-1 min-h-[48px] inline-flex items-center justify-center rounded-xl bg-ink text-white text-base">Call {tel(person.phone)}</a>}
              <button type="button" className={`${button} min-h-[48px]`} onClick={() => setCalling(calling + 1)}>Next</button>
            </div>
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-3 pb-24">
      <h1 className="text-xl font-medium text-ink">What needs you</h1>
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      {data?.failed.length > 0 && <p className="text-sm text-danger" role="alert">Could not check: {data.failed.join(', ')}</p>}

      <div className="flex gap-2 overflow-x-auto pb-1">
        {VIEWS.map(([key, label]) => (
          <button key={key} type="button" className={`${button} shrink-0 ${view === key ? 'bg-ink text-white' : ''}`} onClick={reset(() => { setView(key); setRule(''); })}>{label}</button>
        ))}
      </div>

      {data && view === 'open' && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {data.tiles.map((t: any) => (
            <button key={t.group} type="button" className={`rounded-xl border border-hairline p-3 text-left ${group === t.group ? 'bg-surface-2' : ''}`} onClick={reset(() => { setGroup(group === t.group ? '' : t.group); setRule(''); })}>
              <span className="block text-xs text-muted">{t.label}</span>
              <span className="block text-lg font-medium text-ink">{t.count}</span>
              {t.amountPaise > 0 && <span className="block text-xs text-muted">{rs(t.amountPaise)}</span>}
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <input className={`${field} flex-1 min-w-[10rem]`} placeholder="Name, phone or number" aria-label="Search the list" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <select className={field} value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort">
          <option value="">Most urgent</option>
          <option value="amount">Largest amount</option>
          <option value="days">Longest late</option>
        </select>
        <button type="button" className={button} onClick={reset(() => setBy(by === 'item' ? 'customer' : 'item'))}>{by === 'item' ? 'By customer' : 'By matter'}</button>
        <button type="button" className={button} onClick={() => setCalling(0)}>Start calling</button>
      </div>

      {data?.rules.length > 0 && (
        <select className={`${field} w-full`} value={rule} onChange={(e) => { setRule(e.target.value); setPage(1); }} aria-label="Kind of matter">
          <option value="">Every kind of matter</option>
          {data.rules.map((r: any) => (
            <option key={r.rule} value={r.rule}>{r.label}: {r.count}{r.amountPaise ? ` · ${rs(r.amountPaise)}` : ''}</option>
          ))}
        </select>
      )}

      {picked.length > 0 && (
        <div className="sticky top-16 z-10 flex flex-wrap gap-2 rounded-xl border border-hairline bg-canvas p-2">
          <span className="text-sm text-ink self-center">{picked.length} chosen</span>
          <button type="button" className={button} onClick={() => later(picked)}>Later</button>
          <button type="button" className={button} onClick={() => done({ action: 'handle', keys: picked })}>I’ll do these</button>
          <button type="button" className={button} onClick={() => dismiss(picked)}>Dismiss</button>
        </div>
      )}

      {!data ? (
        <p className="text-sm text-muted">Reading the records…</p>
      ) : data.total === 0 ? (
        <p className="text-sm text-muted">Nothing here.</p>
      ) : by === 'customer' ? (
        data.customers.map((c: any) => (
          <details key={c.customerId} className="rounded-xl border border-hairline px-3">
            <summary className="min-h-[52px] flex items-center justify-between gap-3 text-sm text-ink cursor-pointer">
              <span className="min-w-0 break-words">
                <span className={`text-xs rounded px-1.5 py-0.5 mr-2 ${TONE[c.level as Level]}`}>{LEVEL_WORDS[c.level as Level]}</span>
                {c.name} · {c.count} matter(s)
              </span>
              <span className="shrink-0">{rs(c.amountPaise)}</span>
            </summary>
            <ul className="divide-y divide-hairline">{c.items.map(row)}</ul>
          </details>
        ))
      ) : (
        <ul className="rounded-xl border border-hairline divide-y divide-hairline px-3">{data.items.map(row)}</ul>
      )}

      {data?.totalPages > 1 && (
        <div className="flex items-center justify-between gap-3">
          <button type="button" className={button} disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span className="text-sm text-muted">Page {page} of {data.totalPages} · {data.total}</span>
          <button type="button" className={button} disabled={page >= data.totalPages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
    </div>
  );
}
