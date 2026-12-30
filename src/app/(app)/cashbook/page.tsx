'use client';
// Implements: FR-CSH-01, FR-CSH-03 | Screen: S-50 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §9
// Cash and bank: what is where, what came and went, and why.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { PrintSlip, type Slip } from '@/components/common/PrintSlip';
import CashEntryForm, { type CashFormOptions, type Kind } from '@/components/cash/CashEntryForm';
import Waiting from '@/components/cash/Waiting';
import { todayInIndia, addDays, monthStart } from '@/domain/dates';
import { Amount } from '@/components/ui/Amount';
import { shortRupees } from '@/domain/money';

interface Pot { pot: string; label: string; openingPaise: string; inPaise: string; outPaise: string; closingPaise: string }
interface Line {
  id: string; date: string; time: string; direction: 'IN' | 'OUT'; mode: string; amountPaise: string; title: string; party: string; note: string;
  category: string; utr: string; chequeNo: string; pot: string; potLabel: string; isReversal: boolean; wasReversed: boolean; canReverse: boolean; link: string | null;
}
interface Data extends CashFormOptions {
  pots: Pot[];
  lines: Line[];
  totals: { inPaise: string; outPaise: string; count: number };
}

const money = (p: string | bigint) => `${Number(p) < 0 ? '−' : ''}₹${Math.abs(Number(p) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const chip = (on: boolean) => `shrink-0 min-h-[44px] px-3 rounded-full border text-sm ${on ? 'bg-ink text-canvas border-ink' : 'border-hairline text-ink'}`;
const button = 'min-h-[44px] px-3 rounded-xl border border-hairline text-sm text-ink';
const field = 'w-full min-h-[44px] px-3 rounded-xl border border-hairline bg-canvas text-base text-ink';

const dayName = (iso: string) =>
  iso === todayInIndia()
    ? 'Today'
    : new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export default function CashbookPage() {
  const today = todayInIndia();
  const periods = [
    { label: 'Today', from: today, to: today },
    { label: 'Yesterday', from: addDays(today, -1), to: addDays(today, -1) },
    { label: '7 days', from: addDays(today, -6), to: today },
    { label: 'This month', from: monthStart(today), to: today },
  ];
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [pot, setPot] = useState('');
  const [direction, setDirection] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get('search');
    if (wanted) setSearch(wanted);
  }, []);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Data | null>(null);
  const [pages, setPages] = useState(1);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [form, setForm] = useState<Kind | null>(null);
  const [version, setVersion] = useState(0);
  const [reversing, setReversing] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [slip, setSlip] = useState<Slip | null>(null);
  const [newAccount, setNewAccount] = useState<string | null>(null);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    const q = new URLSearchParams({ from, to, pot, direction, search, page: String(page) });
    try {
      const json = await (await fetch(`/api/v1/cashbook?${q}`, { credentials: 'include' })).json();
      if (request !== latest.current) return;
      if (!json.ok) return setError(json.error || 'Could not load');
      setError('');
      setData(json.data);
      setPages(json.pagination.totalPages);
    } catch {
      if (request === latest.current) setError('No connection. The cash book could not be loaded.');
    }
  }, [from, to, pot, direction, search, page]);
  useEffect(() => {
    const timer = setTimeout(load, search ? 300 : 0);
    return () => clearTimeout(timer);
  }, [load, search]);

  const refresh = () => {
    setVersion((v) => v + 1);
    load();
  };

  const post = async (url: string, body: object) => {
    const res = await fetch(url, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return res.json();
  };

  const reverse = async (id: string) => {
    const json = await post(`/api/v1/cash-txns/${id}/cancel`, { reason });
    setMessage(json.ok ? 'Entry reversed.' : json.error);
    if (json.ok) {
      setReversing(null);
      setReason('');
      refresh();
    }
  };

  const addAccount = async () => {
    const json = await post('/api/v1/cash-accounts', { name: newAccount });
    setMessage(json.ok ? `Added ${json.data.name}.` : json.error);
    if (json.ok) {
      setNewAccount(null);
      refresh();
    }
  };

  const exportCsv = async () => {
    // Every matching line, not only the page on screen
    const q = new URLSearchParams({ from, to, pot, direction, search, limit: '200' });
    const rows: Line[] = [];
    for (let p = 1; ; p++) {
      q.set('page', String(p));
      const json = await (await fetch(`/api/v1/cashbook?${q}`, { credentials: 'include' })).json();
      if (!json.ok) return setError(json.error);
      rows.push(...json.data.lines);
      if (p >= json.pagination.totalPages) break;
    }
    const cell = (v: string) => `"${v.replace(/"/g, '""').replace(/^([=+\-@])/, "'$1")}"`;
    const csv = [
      ['Date', 'Time', 'In', 'Out', 'Paid by', 'Account', 'What', 'Who', 'Note'],
      ...rows.map((l) => [l.date, l.time, l.direction === 'IN' ? String(Number(l.amountPaise) / 100) : '', l.direction === 'OUT' ? String(Number(l.amountPaise) / 100) : '', l.mode, l.potLabel, l.title, l.party, l.note]),
    ]
      .map((r) => r.map(cell).join(','))
      .join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `cashbook-${from}-to-${to}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const days = data ? [...new Set(data.lines.map((l) => l.date))] : [];
  const canAddAccount = data?.role === 'OWNER';
  const canReverse = data?.role === 'OWNER' || data?.role === 'MANAGER';

  return (
    <div className="space-y-4 pb-24 max-w-3xl mx-auto">
      <h1 className="text-2xl font-medium text-ink">Cash and bank</h1>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {message && <p role="status" className="text-sm text-ink">{message}</p>}

      {data && (
        <ul className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {data.pots.map((p) => (
            <li key={p.pot}>
              <button
                type="button"
                aria-pressed={pot === p.pot}
                onClick={() => { setPot(pot === p.pot ? '' : p.pot); setPage(1); }}
                className={`w-full h-full text-left rounded-xl p-3 border ${pot === p.pot ? 'border-ink' : 'border-transparent'} bg-surface-2`}
              >
                <span className="block text-xs text-muted">{p.label}</span>
                <span className="block text-lg font-medium text-ink tabular-nums"><Amount paise={p.closingPaise} /></span>
                <span className="block text-xs text-muted tabular-nums">
                  <span className="whitespace-nowrap">+{shortRupees(p.inPaise) ?? money(p.inPaise)}</span> · <span className="whitespace-nowrap">−{shortRupees(p.outPaise) ?? money(p.outPaise)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <button type="button" onClick={() => setForm('IN')} className="min-h-[52px] rounded-2xl bg-primary text-on-primary font-medium">+ Money in</button>
        <button type="button" onClick={() => setForm('OUT')} className="min-h-[52px] rounded-2xl bg-ink text-canvas font-medium">− Money out</button>
        <button type="button" onClick={() => setForm('MOVE')} className={`${button} min-h-[52px] rounded-2xl`}>Move</button>
        <Link href="/daily-close" className={`${button} min-h-[52px] rounded-2xl inline-flex items-center justify-center`}>Count drawer</Link>
      </div>

      <Waiting version={version} onChanged={load} />

      <div className="flex gap-2 overflow-x-auto">
        {periods.map((p) => (
          <button key={p.label} type="button" className={chip(from === p.from && to === p.to)} onClick={() => { setFrom(p.from); setTo(p.to); setPage(1); }}>
            {p.label}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <input type="date" aria-label="From date" value={from} max={to} onChange={(e) => { setFrom(e.target.value); setPage(1); }} className={field} />
        <input type="date" aria-label="To date" value={to} min={from} onChange={(e) => { setTo(e.target.value); setPage(1); }} className={field} />
      </div>
      <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search name, note, amount, cheque or UTR" aria-label="Search entries" className={field} />
      <div className="flex gap-2 overflow-x-auto">
        {[['', 'Everything'], ['IN', 'Money in'], ['OUT', 'Money out']].map(([value, label]) => (
          <button key={label} type="button" className={chip(direction === value)} onClick={() => { setDirection(value); setPage(1); }}>{label}</button>
        ))}
        <button type="button" className={chip(false)} onClick={exportCsv}>Download</button>
      </div>

      {data && (
        <p className="text-sm text-ink tabular-nums">
          {data.totals.count} entries · in {money(data.totals.inPaise)} · out {money(data.totals.outPaise)}
        </p>
      )}

      {!data && !error && <p className="text-sm text-muted">Loading…</p>}
      {data && data.lines.length === 0 && <p className="py-6 text-center text-sm text-muted">No money moved in this period.</p>}
      {data &&
        days.map((d) => (
          <section key={d}>
            <h2 className="text-xs font-medium text-muted uppercase tracking-wide py-1">{dayName(d)}</h2>
            <ul className="divide-y divide-hairline border-y border-hairline">
              {data.lines.filter((l) => l.date === d).map((l) => (
                <li key={l.id} className="py-2">
                  <details>
                    <summary className="flex items-center justify-between gap-3 min-h-[48px] cursor-pointer list-none">
                      <span className={`min-w-0 ${l.wasReversed ? 'line-through text-muted' : 'text-ink'}`}>
                        <span className="block text-sm truncate">
                          {l.isReversal ? `Reversal: ${l.title}` : l.title}
                          {l.party ? ` · ${l.party}` : ''}
                        </span>
                        <span className="block text-xs text-muted truncate">
                          {l.time} · {l.mode === 'CHEQUE' ? `Cheque ${l.chequeNo}` : l.mode} · {l.potLabel}
                          {l.note ? ` · ${l.note}` : ''}
                        </span>
                      </span>
                      <span className={`shrink-0 text-sm font-medium tabular-nums ${l.direction === 'IN' ? 'text-success' : 'text-danger'}`}>
                        {l.direction === 'IN' ? '+' : '−'} {money(l.amountPaise)}
                      </span>
                    </summary>
                    <div className="pt-2 space-y-2 text-xs text-muted">
                      {(l.category || l.utr || l.note) && <p className="break-words">{[l.category, l.utr && `UTR ${l.utr}`, l.note].filter(Boolean).join(' · ')}</p>}
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          className={button}
                          onClick={() =>
                            setSlip({
                              title: l.direction === 'IN' ? 'Receipt' : 'Payment voucher',
                              number: l.id.slice(-8).toUpperCase(),
                              rows: [['Date', l.date], ['Amount', money(l.amountPaise)], ['For', l.title], ['Who', l.party || '-'], ['Paid by', l.mode], ['Note', l.note || '-']],
                            })
                          }
                        >
                          Print
                        </button>
                        {l.link && <Link href={l.link} className={`${button} inline-flex items-center`}>Open the record</Link>}
                        {l.canReverse && canReverse && reversing !== l.id && (
                          <button type="button" className={`${button} text-danger`} onClick={() => { setReversing(l.id); setReason(''); }}>Reverse</button>
                        )}
                      </div>
                      {reversing === l.id && (
                        <div className="flex flex-wrap gap-2">
                          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why is it wrong?" aria-label="Reason for reversing" className={`${field} flex-1 min-w-[180px]`} />
                          <button type="button" disabled={!reason.trim()} className={`${button} disabled:opacity-50`} onClick={() => reverse(l.id)}>Reverse entry</button>
                          <button type="button" className={button} onClick={() => setReversing(null)}>Keep it</button>
                        </div>
                      )}
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          </section>
        ))}

      {pages > 1 && (
        <div className="flex items-center justify-between">
          <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className={`${button} disabled:opacity-40`}>Newer</button>
          <span className="text-xs text-muted">Page {page} of {pages}</span>
          <button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)} className={`${button} disabled:opacity-40`}>Older</button>
        </div>
      )}

      {canAddAccount &&
        (newAccount === null ? (
          <button type="button" className={button} onClick={() => setNewAccount('')}>Add a bank account</button>
        ) : (
          <div className="flex flex-wrap gap-2">
            <input value={newAccount} onChange={(e) => setNewAccount(e.target.value)} placeholder="Account name, e.g. SBI current" aria-label="Bank account name" className={`${field} flex-1 min-w-[180px]`} />
            <button type="button" className={button} disabled={!newAccount.trim()} onClick={addAccount}>Add</button>
            <button type="button" className={button} onClick={() => setNewAccount(null)}>Cancel</button>
          </div>
        ))}

      {form && data && (
        <CashEntryForm
          kind={form}
          options={data}
          onClose={() => setForm(null)}
          onSaved={(text) => {
            setForm(null);
            setMessage(text);
            refresh();
          }}
        />
      )}
      {slip && <PrintSlip slip={slip} onClose={() => setSlip(null)} />}
    </div>
  );
}
