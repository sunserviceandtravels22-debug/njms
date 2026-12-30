// Implements: FR-GIR-13 | Screen: S-50 | Component: C-31 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §3.1, §3.2
// Girvi in tabs: what to do, customers, tickets, ornaments and money, with filters,
// saved views and a choice of what each row shows.
'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { LeverageMeter } from '@/components/girvi/LeverageMeter';

const TABS = [
  ['todo', 'To do'],
  ['customers', 'Customers'],
  ['tickets', 'Tickets'],
  ['ornaments', 'Ornaments'],
  ['money', 'Money'],
] as const;
type Tab = (typeof TABS)[number][0];

const EXTRAS = [
  ['principal', 'Principal'],
  ['interest', 'Interest'],
  ['value', 'Value'],
  ['room', 'Room'],
  ['grams', 'Weight'],
  ['rate', 'Rate'],
  ['phone', 'Phone'],
  ['locality', 'Locality'],
] as const;

const rs = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
const dmy = (s: string) => s.split('-').reverse().join('/');
const field = 'min-h-[44px] px-3 rounded-xl border border-hairline bg-canvas text-base text-ink';
const button = 'min-h-[44px] px-3 rounded-xl border border-hairline text-sm text-ink disabled:opacity-40';

const read = <T,>(key: string, fallback: T): T => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '') as T;
  } catch {
    return fallback;
  }
};

const BLANK = { search: '', status: 'OPEN', band: '', metal: '', sort: '', vendor: false, udhari: false, minDue: '', dueBefore: '' };

export function GirviBoard({ onOpen, version }: { onOpen: (id: string) => void; version: number }) {
  const [tab, setTab] = useState<Tab>('tickets');
  const [filters, setFilters] = useState(BLANK);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const [columns, setColumns] = useState<string[]>(['principal', 'interest']);
  const [views, setViews] = useState<Array<{ name: string; tab: Tab; filters: typeof BLANK }>>([]);

  useEffect(() => {
    setColumns(read('girvi.columns', ['principal', 'interest']));
    setViews(read('girvi.views', []));
    const wanted = new URLSearchParams(window.location.search).get('search');
    if (wanted) setFilters((f) => ({ ...f, search: wanted, status: 'ALL' }));
  }, []);

  const query = useCallback(() => {
    const q = new URLSearchParams({ tab, page: String(page) });
    for (const [k, v] of Object.entries(filters)) if (v) q.set(k, v === true ? '1' : String(v));
    return q;
  }, [tab, page, filters]);

  const load = useCallback(async () => {
    try {
      const url = tab === 'todo' ? '/api/v1/work?group=' : `/api/v1/girvi/board?${query()}`;
      const json = await (await fetch(url, { credentials: 'include' })).json();
      if (!json.ok) return setError(json.error);
      setError('');
      setData({ tab, ...json.data });
    } catch {
      setError('No connection');
    }
  }, [tab, query]);

  useEffect(() => {
    const timer = setTimeout(load, 300);
    return () => clearTimeout(timer);
  }, [load, version]);

  const set = (patch: Partial<typeof BLANK>) => {
    setFilters({ ...filters, ...patch });
    setPage(1);
  };

  const saveView = () => {
    const name = window.prompt('Name this view, e.g. Over limit, Sadar');
    if (!name?.trim()) return;
    const next = [...views.filter((v) => v.name !== name.trim()), { name: name.trim(), tab, filters }];
    setViews(next);
    localStorage.setItem('girvi.views', JSON.stringify(next));
  };

  const toggleColumn = (key: string) => {
    const next = columns.includes(key) ? columns.filter((c) => c !== key) : [...columns, key];
    setColumns(next);
    localStorage.setItem('girvi.columns', JSON.stringify(next));
  };

  // Everything filtered, not only the page on screen
  const exportRows = async () => {
    const rows: any[] = [];
    for (let at = 1; at <= (data?.totalPages ?? 1) && at <= 40; at++) {
      const q = query();
      q.set('page', String(at));
      const json = await (await fetch(`/api/v1/girvi/board?${q}`, { credentials: 'include' })).json();
      if (json.ok) rows.push(...json.data.rows);
    }
    if (!rows.length) return;
    const keys = Object.keys(rows[0]).filter((k) => !['id', 'customerId', 'loanId'].includes(k));
    const cell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = '﻿' + [keys.join(','), ...rows.map((r) => keys.map((k) => cell(Array.isArray(r[k]) ? r[k].join(' ') : r[k])).join(','))].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `girvi-${tab}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const extra = (r: any) => {
    const parts: Record<string, string> = {
      principal: r.principal !== undefined ? `principal ${rs(r.principal)}` : '',
      interest: r.interest !== undefined ? `interest ${rs(r.interest)}` : '',
      value: r.value ? `value ${rs(r.value)}` : '',
      room: r.value ? (r.room >= 0 ? `room ${rs(r.room)}` : `over ${rs(-r.room)}`) : '',
      grams: r.grams ? `${r.grams.toFixed(3)} g` : '',
      rate: r.rate ? `${r.rate}% a month` : '',
      phone: r.phone ?? '',
      locality: r.locality ?? '',
    };
    return columns.map((c) => parts[c]).filter(Boolean).join(' · ');
  };

  const ready = data && data.tab === tab;
  const listTab = tab === 'tickets' || tab === 'customers';

  return (
    <div className="space-y-3">
      <div className="flex gap-2 overflow-x-auto pb-1" role="tablist">
        {TABS.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} className={`${button} shrink-0 ${tab === key ? 'bg-ink text-white' : ''}`} onClick={() => { setTab(key); setPage(1); }}>
            {label}
          </button>
        ))}
      </div>

      {tab !== 'todo' && (
        <div className="flex flex-wrap gap-2">
          <input className={`${field} flex-1 min-w-[12rem]`} value={filters.search} onChange={(e) => set({ search: e.target.value })} placeholder="Name, phone, girvi number or ornament" aria-label="Search girvi" />
          {listTab && (
            <>
              <select className={field} value={filters.status} onChange={(e) => set({ status: e.target.value })} aria-label="Status">
                <option value="OPEN">Open</option>
                <option value="OVERDUE">Past due</option>
                <option value="REDEEMED">Released</option>
                <option value="FORFEITED">Auctioned</option>
                <option value="ALL">All</option>
              </select>
              <select className={field} value={filters.sort} onChange={(e) => set({ sort: e.target.value })} aria-label="Sort">
                <option value="">Usual order</option>
                <option value="due">Highest due</option>
                <option value="leverage">Highest leverage</option>
                <option value="late">Most days late</option>
                <option value="newest">Newest</option>
                <option value="name">Name</option>
              </select>
            </>
          )}
          {tab === 'ornaments' && (
            <select className={field} value={filters.metal} onChange={(e) => set({ metal: e.target.value })} aria-label="Metal">
              <option value="">Gold and silver</option>
              <option value="GOLD">Gold</option>
              <option value="SILVER">Silver</option>
            </select>
          )}
        </div>
      )}

      {listTab && (
        <details className="text-sm">
          <summary className="min-h-[44px] flex items-center text-link cursor-pointer">Filters, saved views and what to show</summary>
          <div className="space-y-2 pt-1">
            <div className="flex flex-wrap gap-2">
              <select className={field} value={filters.band} onChange={(e) => set({ band: e.target.value })} aria-label="Leverage">
                <option value="">Any leverage</option>
                <option value="SAFE">Safe</option>
                <option value="NEAR">Near limit</option>
                <option value="OVER">Over limit</option>
                <option value="UNDER_WATER">Under water</option>
              </select>
              <select className={field} value={filters.metal} onChange={(e) => set({ metal: e.target.value })} aria-label="Metal">
                <option value="">Any metal</option>
                <option value="GOLD">Gold</option>
                <option value="SILVER">Silver</option>
              </select>
              <input className={`${field} w-36`} type="number" inputMode="numeric" placeholder="Due at least ₹" value={filters.minDue} onChange={(e) => set({ minDue: e.target.value })} aria-label="Due at least" />
              <label className="flex items-center gap-2 text-muted">Due by <input className={field} type="date" value={filters.dueBefore} onChange={(e) => set({ dueBefore: e.target.value })} /></label>
              <label className="flex items-center gap-2 min-h-[44px] text-ink"><input type="checkbox" className="w-5 h-5" checked={filters.vendor} onChange={(e) => set({ vendor: e.target.checked })} />With a vendor</label>
              <label className="flex items-center gap-2 min-h-[44px] text-ink"><input type="checkbox" className="w-5 h-5" checked={filters.udhari} onChange={(e) => set({ udhari: e.target.checked })} />Also has udhari</label>
            </div>
            <div className="flex flex-wrap gap-2">
              {views.map((v) => (
                <button key={v.name} type="button" className={button} onClick={() => { setTab(v.tab); setFilters(v.filters); setPage(1); }}>{v.name}</button>
              ))}
              <button type="button" className={button} onClick={saveView}>Save this view</button>
              <button type="button" className={button} onClick={() => set(BLANK)}>Clear</button>
              <button type="button" className={button} onClick={exportRows}>Export</button>
            </div>
            <div className="flex flex-wrap gap-x-4">
              {EXTRAS.map(([key, label]) => (
                <label key={key} className="flex items-center gap-2 min-h-[44px] text-ink">
                  <input type="checkbox" className="w-5 h-5" checked={columns.includes(key)} onChange={() => toggleColumn(key)} />
                  {label}
                </label>
              ))}
            </div>
          </div>
        </details>
      )}

      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      {!ready ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : tab === 'todo' ? (
        <Todo data={data} />
      ) : (
        <>
          <p className="text-sm text-muted">
            {tab === 'tickets' && `${data.totals.tickets} ticket(s) · principal ${rs(data.totals.principal)} · interest ${rs(data.totals.interest)} · due ${rs(data.totals.due)} · value ${rs(data.totals.value)}`}
            {tab === 'customers' && `${data.totals.customers} customer(s) · due ${rs(data.totals.due)} · metal ${rs(data.totals.value)}`}
            {tab === 'ornaments' && `${data.totals.pieces} piece(s) · ${data.totals.grossGrams.toFixed(3)} g`}
            {tab === 'money' && `${dmy(data.from)} to ${dmy(data.to)} · received ${rs(data.totals.in)} · paid out ${rs(data.totals.out)}`}
          </p>
          {data.rows.length === 0 ? (
            <p className="text-sm text-muted">Nothing matches.</p>
          ) : (
            <ul className="grid gap-2 lg:grid-cols-2">
              {data.rows.map((r: any) =>
                listTab ? (
                  <li key={r.id} className="rounded-xl border border-hairline">
                    {tab === 'tickets' ? (
                      <button type="button" className="w-full text-left p-3 space-y-1" onClick={() => onOpen(r.id)}>
                        <span className="flex justify-between gap-2">
                          <span className="min-w-0 text-sm font-medium text-ink break-words">{r.customer} <span className="text-muted font-normal">· {r.loanNo}</span></span>
                          <span className="shrink-0 text-sm font-medium text-ink">{rs(r.due)}</span>
                        </span>
                        <span className="block text-xs text-muted break-words">
                          {r.items}
                          {r.daysLate > 0 ? ` · ${r.daysLate} days past due` : r.dueDate && r.open ? ` · due ${dmy(r.dueDate)}` : ''}
                          {!r.open ? ` · ${r.status.toLowerCase()}` : ''}
                          {r.vendor ? ' · with vendor' : ''}
                        </span>
                        {extra(r) && <span className="block text-xs text-muted">{extra(r)}</span>}
                        {r.open && <LeverageMeter leveragePct={r.leveragePct} limitPct={data.limitPct} band={r.band} compact />}
                      </button>
                    ) : (
                      <Link href={`/customers/${r.id}`} className="block p-3 space-y-1">
                        <span className="flex justify-between gap-2">
                          <span className="min-w-0 text-sm font-medium text-ink break-words">{r.customer}</span>
                          <span className="shrink-0 text-sm font-medium text-ink">{rs(r.due)}</span>
                        </span>
                        <span className="block text-xs text-muted">
                          {r.tickets} ticket(s){r.udhari > 0 ? ` · udhari ${rs(r.udhari)}` : ''}{r.dueDate ? ` · next due ${dmy(r.dueDate)}` : ''}{r.flags.length ? ` · ${r.flags.join(', ')}` : ''}
                        </span>
                        {extra(r) && <span className="block text-xs text-muted">{extra(r)}</span>}
                        <LeverageMeter leveragePct={r.leveragePct} limitPct={data.limitPct} band={r.band} roomRupees={r.room} />
                      </Link>
                    )}
                  </li>
                ) : tab === 'ornaments' ? (
                  <li key={r.id} className="rounded-xl border border-hairline">
                    <button type="button" className="w-full text-left p-3" onClick={() => onOpen(r.loanId)}>
                      <span className="block text-sm text-ink break-words">{r.name} · {r.grossGrams} g {r.purity}</span>
                      <span className="block text-xs text-muted break-words">{r.place}{r.seal ? ` · seal ${r.seal}` : ''} · {r.loanNo} · {r.customer}</span>
                    </button>
                  </li>
                ) : (
                  <li key={r.id} className="rounded-xl border border-hairline">
                    <button type="button" className="w-full text-left p-3 flex justify-between gap-3" disabled={!r.loanId} onClick={() => r.loanId && onOpen(r.loanId)}>
                      <span className="min-w-0">
                        <span className="block text-sm text-ink break-words">{r.customer} · {r.loanNo}</span>
                        <span className="block text-xs text-muted break-words">{dmy(r.date)} · {r.what} · {r.mode.toLowerCase()}{r.note ? ` · ${r.note}` : ''}</span>
                      </span>
                      <span className={`shrink-0 text-sm ${r.direction === 'IN' ? 'text-success' : 'text-ink'}`}>{r.direction === 'IN' ? '+' : '−'}{rs(r.rupees)}</span>
                    </button>
                  </li>
                ),
              )}
            </ul>
          )}
          {data.totalPages > 1 && (
            <div className="flex items-center justify-between gap-3">
              <button type="button" className={button} disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
              <span className="text-sm text-muted">Page {data.page} of {data.totalPages}</span>
              <button type="button" className={button} disabled={page >= data.totalPages} onClick={() => setPage(page + 1)}>Next</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

const GIRVI_RULES = ['girvi-due', 'over-limit', 'hand-back', 'recall', 'girvi-interest', 'surplus'];

function Todo({ data }: { data: any }) {
  const rules = data.rules.filter((r: any) => GIRVI_RULES.includes(r.rule));
  return rules.length === 0 ? (
    <p className="text-sm text-muted">Nothing on girvi needs you.</p>
  ) : (
    <ul className="rounded-xl border border-hairline divide-y divide-hairline">
      {rules.map((r: any) => (
        <li key={r.rule}>
          <Link href="/alerts" className="min-h-[52px] px-3 flex justify-between items-center gap-3 text-sm text-ink">
            <span>{r.label}</span>
            <span className="shrink-0">{r.count}{r.amountPaise ? ` · ${rs(r.amountPaise / 100)}` : ''}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
