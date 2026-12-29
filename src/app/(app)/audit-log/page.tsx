'use client';
// Implements: FR-PLT-05 | Screen: S-81 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §10
// What happened in the shop, who did it, and what changed.
import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { addDays, todayInIndia } from '@/domain/dates';

interface Entry {
  id: string; at: string; by: string; did: string; subject: string; area: string; important: boolean; reason: string;
  changes: { label: string; before: string; after: string }[]; link: string | null; recordId: string; protected: boolean;
}
interface Response { data: Entry[]; users: { id: string; name: string }[]; areas: string[]; pagination: { total: number; totalPages: number } }

const field = 'w-full min-h-[44px] px-3 rounded-xl border border-hairline bg-canvas text-base text-ink';
const button = 'min-h-[44px] px-3 rounded-xl border border-hairline text-sm text-ink disabled:opacity-40';
const chip = (on: boolean) => `shrink-0 min-h-[44px] px-3 rounded-full border text-sm ${on ? 'bg-ink text-canvas border-ink' : 'border-hairline text-ink'}`;
const istDay = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const time = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' });

function Log() {
  const record = useSearchParams().get('record') ?? '';
  const today = todayInIndia();
  const periods = [
    { label: 'All time', from: '' },
    { label: 'Today', from: today },
    { label: '7 days', from: addDays(today, -6) },
    { label: '30 days', from: addDays(today, -29) },
  ];
  const [from, setFrom] = useState('');
  const [area, setArea] = useState('');
  const [person, setPerson] = useState('');
  const [important, setImportant] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Response | null>(null);
  const [error, setError] = useState('');
  const [check, setCheck] = useState<{ valid: boolean; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const latest = useRef(0);

  const query = useCallback(
    (extra: Record<string, string> = {}) =>
      new URLSearchParams({ from, area, user: person, important: important ? '1' : '', search, record, page: String(page), ...extra }),
    [from, area, person, important, search, record, page],
  );

  const load = useCallback(async () => {
    const request = ++latest.current;
    try {
      const json = await (await fetch(`/api/v1/audit-log?${query()}`, { credentials: 'include' })).json();
      if (request !== latest.current) return;
      if (!json.ok) return setError(json.error || 'Could not load');
      setResult(json);
      setError('');
    } catch {
      if (request === latest.current) setError('No connection');
    }
  }, [query]);
  useEffect(() => {
    const timer = setTimeout(load, search ? 300 : 0);
    return () => clearTimeout(timer);
  }, [load, search]);

  const verify = async () => {
    setBusy(true);
    try {
      const json = await (await fetch('/api/v1/audit/verify', { method: 'POST', credentials: 'include' })).json();
      setCheck(json.ok ? json.data : { valid: false, message: json.error });
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = async () => {
    const rows: Entry[] = [];
    for (let p = 1; ; p++) {
      const json = await (await fetch(`/api/v1/audit-log?${query({ page: String(p), limit: '500' })}`, { credentials: 'include' })).json();
      if (!json.ok) return setError(json.error);
      rows.push(...json.data);
      if (p >= json.pagination.totalPages) break;
    }
    const cell = (v: string) => `"${v.replace(/"/g, '""').replace(/^([=+\-@])/, "'$1")}"`;
    const csv = [
      ['Date', 'Time', 'Who', 'Did', 'What', 'Area', 'Reason', 'Changes'],
      ...rows.map((e) => [istDay(e.at), time(e.at), e.by, e.did, e.subject, e.area, e.reason, e.changes.map((c) => `${c.label}: ${c.before} -> ${c.after}`).join('; ')]),
    ]
      .map((r) => r.map(cell).join(','))
      .join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `activity-log-${today}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const reset = (fn: () => void) => () => {
    fn();
    setPage(1);
  };
  const days = result ? [...new Set(result.data.map((e) => istDay(e.at)))] : [];

  return (
    <div className="max-w-2xl mx-auto space-y-3 pb-24">
      <h1 className="text-2xl font-medium text-ink">Activity log</h1>
      {record && (
        <p className="text-sm text-muted">
          History of one record. <Link href="/audit-log" className="text-link underline">Show everything</Link>
        </p>
      )}
      <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search a name, bill, tag, amount or reason" aria-label="Search the log" className={field} />
      <div className="flex gap-2 overflow-x-auto">
        <button type="button" aria-pressed={important} className={chip(important)} onClick={reset(() => setImportant(!important))}>Important only</button>
        {periods.map((p) => (
          <button key={p.label} type="button" className={chip(from === p.from)} onClick={reset(() => setFrom(p.from))}>{p.label}</button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <select value={area} onChange={(e) => { setArea(e.target.value); setPage(1); }} aria-label="Part of the shop" className={field}>
          <option value="">All areas</option>
          {result?.areas.map((a) => (
            <option key={a} value={a}>{a}</option>
          ))}
        </select>
        <select value={person} onChange={(e) => { setPerson(e.target.value); setPage(1); }} aria-label="Person" className={field}>
          <option value="">Everyone</option>
          {result?.users.map((u) => (
            <option key={u.id} value={u.id}>{u.name}</option>
          ))}
        </select>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-muted">{result ? `${result.pagination.total} entries` : ''}</span>
        <span className="flex gap-2">
          <button type="button" className={button} disabled={busy} onClick={verify}>{busy ? 'Checking…' : 'Check for tampering'}</button>
          <button type="button" className={button} onClick={exportCsv}>Download</button>
        </span>
      </div>
      {check && (
        <p role="status" className={`rounded-xl p-3 text-sm ${check.valid ? 'bg-surface-2 text-success' : 'border border-danger text-danger'}`}>
          {check.message}
        </p>
      )}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {!result && !error && <p className="text-sm text-muted">Loading…</p>}
      {result && result.data.length === 0 && <p className="py-8 text-center text-sm text-muted">Nothing matches.</p>}

      {result &&
        days.map((d) => (
          <section key={d}>
            <h2 className="text-xs font-medium uppercase tracking-wide text-muted py-1">
              {d === today ? 'Today' : new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}
            </h2>
            <ul className="divide-y divide-hairline border-y border-hairline">
              {result.data.filter((e) => istDay(e.at) === d).map((e) => (
                <li key={e.id}>
                  <details>
                    <summary className="flex gap-2 py-2 min-h-[56px] cursor-pointer list-none">
                      <span aria-label={e.important ? 'Important' : undefined} className={`mt-1.5 h-2.5 w-2.5 rounded-full shrink-0 ${e.important ? 'bg-danger' : 'bg-surface-2'}`} />
                      <span className="min-w-0">
                        <span className="block text-sm text-ink break-words">
                          <span className="font-medium">{e.by}</span> {e.did}
                          {e.subject ? `: ${e.subject}` : ''}
                        </span>
                        <span className="block text-xs text-muted break-words">
                          {time(e.at)} · {e.area}
                          {e.reason ? ` · ${e.reason}` : ''}
                        </span>
                      </span>
                    </summary>
                    <div className="pl-5 pb-3 space-y-2 text-xs">
                      {e.changes.length > 0 ? (
                        <dl className="rounded-lg bg-surface-2 p-2 space-y-1">
                          {e.changes.map((c) => (
                            <div key={c.label} className="flex flex-wrap gap-x-2">
                              <dt className="text-muted">{c.label}:</dt>
                              <dd className="text-ink break-words min-w-0">
                                {c.before && c.after ? <><span className="line-through text-muted">{c.before}</span> → {c.after}</> : c.after || c.before}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      ) : (
                        <p className="text-muted">No figures were recorded for this.</p>
                      )}
                      <div className="flex flex-wrap items-center gap-2">
                        {e.link && <Link href={e.link} className={`${button} inline-flex items-center`}>Open it</Link>}
                        {!record && <Link href={`/audit-log?record=${encodeURIComponent(e.recordId)}`} className={`${button} inline-flex items-center`}>Its history</Link>}
                        {!e.protected && <span className="text-muted">Made before protection began</span>}
                      </div>
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          </section>
        ))}

      {result && result.pagination.totalPages > 1 && (
        <div className="flex items-center justify-between">
          <button type="button" className={button} disabled={page <= 1} onClick={() => setPage(page - 1)}>Newer</button>
          <span className="text-xs text-muted">Page {page} of {result.pagination.totalPages}</span>
          <button type="button" className={button} disabled={page >= result.pagination.totalPages} onClick={() => setPage(page + 1)}>Older</button>
        </div>
      )}
    </div>
  );
}

export default function AuditLogPage() {
  return (
    <Suspense fallback={<p className="p-4 text-sm text-muted">Loading…</p>}>
      <Log />
    </Suspense>
  );
}
