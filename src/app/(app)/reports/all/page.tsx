'use client';
// Implements: FR-REP-01 | Screen: S-80 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §10
import { totalWeight } from '@/domain/weight';
import { todayInIndia } from '@/domain/dates';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { Download, Printer } from 'lucide-react';
import { toCsv, type Column, type Row } from '@/domain/reports/summary';

const ReportChart = dynamic(() => import('@/components/common/ReportChart'), { ssr: false });

const input = 'min-h-[44px] px-3 bg-canvas border border-hairline rounded-md text-base text-ink';
const show = (value: unknown, type: Column['type']) => {
  if (value === null || value === undefined || value === '') return '';
  if (type === 'money') return `₹${Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
  if (type === 'grams') return totalWeight(Number(value));
  if (type === 'percent') return `${value}%`;
  if (type === 'date') return String(value).split('-').reverse().join('/');
  return String(value);
};
const today = () => todayInIndia();

export default function AllReportsPage() {
  const [list, setList] = useState<Array<{ id: string; title: string; group: string; dated: boolean }>>([]);
  const [id, setId] = useState('');
  const [from, setFrom] = useState(`${today().slice(0, 7)}-01`);
  const [to, setTo] = useState(today());
  const [data, setData] = useState<{ title: string; columns: Column[]; rows: Row[]; totals: Record<string, number>; chart?: { x: string; y: string }; note?: string } | null>(null);
  const [message, setMessage] = useState('');
  const [cards, setCards] = useState(100); // phone cards drawn so far

  useEffect(() => {
    fetch('/api/v1/reports/run', { credentials: 'include' })
      .then((r) => r.json())
      .then((json) => {
        if (!json.ok) return setMessage(json.error);
        setList(json.data);
        const wanted = window.location.hash.slice(1);
        setId(json.data.some((r: any) => r.id === wanted) ? wanted : json.data[0]?.id || '');
      })
      .catch(() => setMessage('No connection'));
  }, []);

  useEffect(() => {
    if (!id) return;
    window.history.replaceState(null, '', `#${id}`);
    setData(null);
    setCards(100);
    setMessage('');
    fetch(`/api/v1/reports/run?report=${id}&from=${from}&to=${to}`, { credentials: 'include' })
      .then((r) => r.json())
      .then((json) => (json.ok ? setData(json.data) : setMessage(json.error)))
      .catch(() => setMessage('No connection'));
  }, [id, from, to]);

  const current = list.find((r) => r.id === id);
  const download = () => {
    if (!data) return;
    const url = URL.createObjectURL(new Blob(['﻿' + toCsv(data.columns, data.rows)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${id}-${current?.dated ? `${from}-to-${to}` : today()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4 pb-24">
      <h1 className="text-2xl font-medium text-ink">{data?.title ?? 'Reports'}</h1>

      <div className="flex flex-wrap items-end gap-2 print:hidden">
        <label className="block w-full sm:w-auto min-w-0 text-xs text-muted space-y-1">
          <span>Report</span>
          <select value={id} onChange={(e) => setId(e.target.value)} className={`${input} w-full max-w-full`}>
            {[...new Set(list.map((r) => r.group))].map((group) => (
              <optgroup key={group} label={group}>
                {list.filter((r) => r.group === group).map((r) => (
                  <option key={r.id} value={r.id}>{r.title}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        {current?.dated && (
          <>
            <label className="block text-xs text-muted space-y-1">
              <span>From</span>
              <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={input} />
            </label>
            <label className="block text-xs text-muted space-y-1">
              <span>To</span>
              <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={input} />
            </label>
          </>
        )}
        <button type="button" onClick={download} disabled={!data} className="min-h-[44px] inline-flex items-center gap-2 px-4 rounded-2xl border border-hairline text-sm text-ink disabled:opacity-50">
          <Download className="w-4 h-4" /> Excel (CSV)
        </button>
        <button type="button" onClick={() => window.print()} disabled={!data} className="min-h-[44px] inline-flex items-center gap-2 px-4 rounded-2xl border border-hairline text-sm text-ink disabled:opacity-50">
          <Printer className="w-4 h-4" /> Print / PDF
        </button>
      </div>

      {message && <p className="text-sm text-danger">{message}</p>}
      {!data && !message && <p className="p-8 text-center text-sm text-text-muted">Preparing report…</p>}

      {data && (
        <>
          {data.note && <p className="text-sm text-text-muted">{data.note}</p>}
          {Object.keys(data.totals).length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {data.columns.filter((c) => c.total).map((c) => (
                <div key={c.key} className="bg-surface-2 rounded-xl p-3">
                  <span className="block text-xs text-text-muted">{c.label}</span>
                  <span className="block text-lg font-medium text-ink tabular-nums">{show(data.totals[c.key], c.type)}</span>
                </div>
              ))}
            </div>
          )}
          {data.chart && data.rows.length > 1 && <ReportChart rows={data.rows} x={data.chart.x} y={data.chart.y} />}

          {data.rows.length === 0 ? (
            <p className="border border-dashed border-hairline rounded-xl p-8 text-center text-sm text-text-muted">Nothing for this choice.</p>
          ) : (
            <>
              {/* Cards on a phone */}
              <ul className="space-y-2 lg:hidden print:hidden">
                {data.rows.slice(0, cards).map((row, i) => {
                  const body = (
                    <dl className="border border-hairline rounded-xl p-3 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
                      {data.columns.map((c) => (
                        <React.Fragment key={c.key}>
                          <dt className="text-text-muted">{c.label}</dt>
                          <dd className="text-right text-ink break-words">{show(row[c.key], c.type)}</dd>
                        </React.Fragment>
                      ))}
                    </dl>
                  );
                  return <li key={i}>{row.href ? <Link href={row.href} className="block">{body}</Link> : body}</li>;
                })}
              </ul>
              {/* Table on a PC and on paper */}
              <div className="hidden lg:block print:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-hairline text-left text-text-muted">
                      {data.columns.map((c) => (
                        <th key={c.key} className={`py-2 pr-3 font-medium ${c.type === 'money' || c.type === 'grams' || c.type === 'number' ? 'text-right' : ''}`}>{c.label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map((row, i) => (
                      <tr key={i} className="border-b border-hairline">
                        {data.columns.map((c, n) => (
                          <td key={c.key} className={`py-2 pr-3 tabular-nums ${c.type === 'money' || c.type === 'grams' || c.type === 'number' ? 'text-right' : ''}`}>
                            {n === 0 && row.href ? <Link href={row.href} className="text-link">{show(row[c.key], c.type)}</Link> : show(row[c.key], c.type)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {data.rows.length > cards && (
                <button type="button" onClick={() => setCards(cards + 100)} className="lg:hidden w-full min-h-[44px] rounded-2xl border border-hairline text-sm text-ink">
                  Show more ({data.rows.length - cards} left)
                </button>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
