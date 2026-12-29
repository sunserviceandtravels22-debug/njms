'use client';
// Implements: FR-RPT-03 | Screen: S-61 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §5
// Profit, laid out as it is worked out, with what could not be counted said plainly.
import React, { useCallback, useEffect, useState } from 'react';
import { addDays, financialYearStart, monthStart, todayInIndia } from '@/domain/dates';
import { MoneyInput } from '@/components/ui/MoneyInput';

interface Line { name: string; paise: string }
interface Missing { saleItemId: string; invoiceNo: string; date: string; customer: string; name: string; netGrams: number; soldPaise: string; metalValuePaise: string }
interface Data {
  salesPaise: string; costPaise: string; grossPaise: string; otherIncome: Line[]; expenses: Line[]; netPaise: string;
  unknownSalesPaise: string; unknownBills: number; unbilledGoodsPaise: string; estimatedLines: number;
  missing: Missing[]; missingCount: number; losses: { invoiceNo: string; date: string; profit: string }[];
}

const money = (p: string | number) => `${Number(p) < 0 ? '−' : ''}₹${Math.abs(Number(p) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const button = 'min-h-[44px] px-3 rounded-xl border border-hairline text-sm text-ink disabled:opacity-50';
const chip = (on: boolean) => `shrink-0 min-h-[44px] px-3 rounded-full border text-sm ${on ? 'bg-ink text-canvas border-ink' : 'border-hairline text-ink'}`;

function Row({ label, value, strong, tone }: { label: string; value: string; strong?: boolean; tone?: 'good' | 'bad' }) {
  return (
    <div className={`flex justify-between gap-3 py-2 ${strong ? 'border-t-2 border-ink font-medium text-ink' : ''}`}>
      <dt className="min-w-0">{label}</dt>
      <dd className={`shrink-0 tabular-nums ${tone === 'good' ? 'text-success' : tone === 'bad' ? 'text-danger' : ''}`}>{value}</dd>
    </div>
  );
}

export default function ProfitPage() {
  const today = todayInIndia();
  const periods = [
    { label: 'Today', from: today, to: today },
    { label: '7 days', from: addDays(today, -6), to: today },
    { label: 'This month', from: monthStart(today), to: today },
    { label: 'This year', from: financialYearStart(today), to: today },
  ];
  const [period, setPeriod] = useState(periods[2]);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [costs, setCosts] = useState<Record<string, { value: string; estimate: boolean }>>({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const json = await (await fetch(`/api/v1/reports/profit?from=${period.from}&to=${period.to}`, { credentials: 'include' })).json();
      if (json.ok) {
        setData(json.data);
        setError('');
      } else setError(json.error || 'Could not load');
    } catch {
      setError('No connection');
    }
  }, [period.from, period.to]);
  useEffect(() => {
    load();
  }, [load]);

  const save = async (id: string) => {
    const entry = costs[id];
    setBusy(true);
    setMessage('');
    try {
      const res = await fetch('/api/v1/reports/profit', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ saleItemId: id, costRupees: entry.value, estimate: entry.estimate }),
      });
      const json = await res.json();
      setMessage(json.ok ? json.message : json.error);
      if (json.ok) await load();
    } catch {
      setMessage('No connection. Nothing was saved.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-4 pb-24">
      <h1 className="text-2xl font-medium text-ink">Profit</h1>
      <div className="flex gap-2 overflow-x-auto">
        {periods.map((p) => (
          <button key={p.label} type="button" className={chip(period.label === p.label)} onClick={() => setPeriod(p)}>{p.label}</button>
        ))}
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {!data && !error && <p className="text-sm text-muted">Working it out…</p>}

      {data && (
        <>
          <dl className="rounded-xl border border-hairline p-3 text-sm">
            <Row label="Sales before GST, less returns" value={money(data.salesPaise)} />
            <Row label="− Cost of those goods" value={money(data.costPaise)} />
            <Row label="Gross profit" value={money(data.grossPaise)} strong />
            {data.otherIncome.map((l) => (
              <Row key={l.name} label={`+ ${l.name}`} value={money(l.paise)} />
            ))}
            {data.expenses.map((l) => (
              <Row key={l.name} label={`− ${l.name}`} value={money(l.paise)} />
            ))}
            <Row label="Net profit" value={money(data.netPaise)} strong tone={Number(data.netPaise) < 0 ? 'bad' : 'good'} />
          </dl>

          {data.unknownBills > 0 && (
            <p role="alert" className="text-sm text-danger">
              {money(data.unknownSalesPaise)} of sales on {data.unknownBills} bill(s) have no cost and are not in these figures.
            </p>
          )}
          {Number(data.unbilledGoodsPaise) > 0 && (
            <p className="text-sm text-danger">
              {money(data.unbilledGoodsPaise)} of goods were given on udhari without a bill. Make bills for them to count the profit.
            </p>
          )}
          {data.estimatedLines > 0 && <p className="text-xs text-muted">{data.estimatedLines} line(s) use an estimated cost.</p>}
          <p className="text-xs text-muted">
            Never counted: GST, money lent or returned, udhari collections, the owner’s own money, stock bought and payments to wholesalers.
          </p>

          {data.losses.length > 0 && (
            <details className="rounded-xl border border-hairline p-3">
              <summary className="min-h-[44px] flex items-center cursor-pointer text-sm text-danger">{data.losses.length} bill(s) sold below cost</summary>
              <ul className="divide-y divide-hairline text-sm">
                {data.losses.map((l) => (
                  <li key={l.invoiceNo} className="py-2 flex justify-between gap-2">
                    <span>{l.invoiceNo} · {l.date}</span>
                    <span className="tabular-nums text-danger">{money(l.profit)}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}

          {data.missingCount > 0 && (
            <section className="rounded-xl border border-hairline p-3 space-y-2">
              <h2 className="text-base font-medium text-ink">Bill lines with no cost ({data.missingCount})</h2>
              {message && <p role="status" className="text-sm text-ink">{message}</p>}
              <ul className="divide-y divide-hairline">
                {data.missing.map((m) => {
                  const entry = costs[m.saleItemId] ?? { value: '', estimate: false };
                  return (
                    <li key={m.saleItemId} className="py-3 space-y-2">
                      <p className="text-sm text-ink break-words">
                        {m.name} · {m.netGrams.toFixed(3)} g
                        <span className="block text-xs text-muted">{m.invoiceNo} · {m.date} · {m.customer} · sold {money(m.soldPaise)}</span>
                      </p>
                      <MoneyInput
                        value={entry.value}
                        onValue={(value) => setCosts({ ...costs, [m.saleItemId]: { value, estimate: false } })}
                        aria-label={`Cost of ${m.name} on ${m.invoiceNo}`}
                        placeholder="What it cost"
                      />
                      <div className="flex flex-wrap gap-2">
                        {Number(m.metalValuePaise) > 0 && (
                          <button type="button" className={button} onClick={() => setCosts({ ...costs, [m.saleItemId]: { value: String(Number(m.metalValuePaise) / 100), estimate: true } })}>
                            Use metal value {money(m.metalValuePaise)} as an estimate
                          </button>
                        )}
                        <button type="button" className={`${button} bg-surface-2`} disabled={busy || !entry.value} onClick={() => save(m.saleItemId)}>
                          Save{entry.estimate ? ' estimate' : ''}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
