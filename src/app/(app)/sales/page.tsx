'use client';
// Implements: FR-SAL-09 | Screen: S-33 | Doc: docs/plans/2026-12-29-part7-sales-history.md §2
import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BillPanel } from '@/components/sales/BillPanel';
import { addDays, financialYearStart, monthStart, todayInIndia } from '@/domain/dates';

const input = 'min-h-[44px] px-3 rounded-xl border border-hairline bg-canvas text-base text-ink';
const money = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
const date = (d: string) => d.split('-').reverse().join('/');
const words = (s: string) => s.toLowerCase().replace(/_/g, ' ');

const TABS = [['bills', 'Bills'], ['returns', 'Returns'], ['unpaid', 'Unpaid'], ['summary', 'Summary']] as const;
type Tab = (typeof TABS)[number][0];

const RANGES: Array<[string, string, (today: string) => [string, string]]> = [
  ['today', 'Today', (t) => [t, t]],
  ['yesterday', 'Yesterday', (t) => [addDays(t, -1), addDays(t, -1)]],
  ['week', 'Last 7 days', (t) => [addDays(t, -6), t]],
  ['month', 'This month', (t) => [monthStart(t), t]],
  ['year', 'This year', (t) => [financialYearStart(t), t]],
  ['all', 'All', () => ['', '']],
];

export default function SalesPage() {
  const [tab, setTab] = useState<Tab>('bills');
  const [range, setRange] = useState('month');
  const [dates, setDates] = useState(() => RANGES[3][2](todayInIndia()));
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [page, setPage] = useState(1);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const request = useRef(0);

  // A link such as /sales?search=INV-12 looks across all dates
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get('search');
    if (wanted) {
      setSearch(wanted);
      setRange('all');
      setDates(['', '']);
    }
  }, []);

  const load = useCallback(async () => {
    const mine = ++request.current;
    const q = new URLSearchParams({ page: String(page), search });
    if (dates[0]) q.set('from', dates[0]);
    if (dates[1]) q.set('to', dates[1]);
    for (const [k, v] of Object.entries(filters)) if (v) q.set(k, v);
    if (tab === 'unpaid') q.set('paid', 'unpaid');
    if (tab === 'summary') q.set('summary', '1');
    try {
      const res = await fetch(`/api/v1/sales?${q}`, { credentials: 'include' });
      const json = await res.json();
      if (mine !== request.current) return;
      if (!json.ok) return setError(json.error || 'Could not load.');
      setError('');
      setData(json);
    } catch {
      if (mine === request.current) setError('No connection.');
    }
  }, [page, search, dates, filters, tab]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  const set = (patch: Record<string, string>) => {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(1);
  };
  const pick = (key: string, label: string, options: Array<[string, string]>) => (
    <select aria-label={label} className={input} value={filters[key] ?? ''} onChange={(e) => set({ [key]: e.target.value })}>
      {options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
    </select>
  );

  const totals = data?.totals;
  const bills: any[] = (data?.data ?? []).filter((b: any) => tab !== 'returns' || b.status === 'RETURNED' || b.status === 'PARTIAL_RETURN');
  const badge = (b: any) =>
    b.status !== 'COMPLETED' ? words(b.status) : b.dueRupees > 0 ? `due ${money(b.dueRupees)}` : 'paid';

  const chart = (title: string, rows: Array<{ name: string; value: number }>) => (
    <section className="rounded-xl border border-hairline p-3 min-w-0">
      <h2 className="text-base font-medium text-ink">{title}</h2>
      {rows.length === 0 ? (
        <p className="py-4 text-sm text-text-muted">No sales in these dates.</p>
      ) : (
        <>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={rows}>
                <CartesianGrid vertical={false} stroke="#e0e2e6" />
                <XAxis dataKey="name" fontSize={11} />
                <YAxis fontSize={11} width={56} />
                <Tooltip formatter={(v) => [money(Number(v)), 'Sales']} />
                <Bar dataKey="value" fill="#181d26" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <ul className="text-sm">
            {rows.map((r) => (
              <li key={r.name} className="flex justify-between border-t border-hairline py-1">
                <span className="text-ink break-words">{r.name}</span>
                <span className="tabular-nums text-text-muted">{money(r.value)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );

  return (
    <div className="space-y-3 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-medium text-ink">Sales</h1>
        <div className="flex gap-2">
          <a href="/api/v1/export/excel/sales" className={`${input} inline-flex items-center text-sm`}>Excel</a>
          <Link href="/sales/pos" className="min-h-[44px] inline-flex items-center px-4 rounded-2xl bg-primary text-on-primary text-sm font-medium">New bill</Link>
        </div>
      </div>

      <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-hairline">
        {TABS.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => { setTab(key); setPage(1); }}
            className={`min-h-[44px] shrink-0 px-3 text-sm border-b-2 ${tab === key ? 'border-ink text-ink font-medium' : 'border-transparent text-text-muted'}`}>
            {label}
          </button>
        ))}
      </div>

      <div className="flex gap-2 overflow-x-auto">
        {RANGES.map(([key, label, make]) => (
          <button key={key} type="button" aria-pressed={range === key}
            onClick={() => { setRange(key); setDates(make(todayInIndia())); setPage(1); }}
            className={`min-h-[44px] shrink-0 px-4 rounded-full border text-sm ${range === key ? 'bg-primary text-on-primary border-primary' : 'border-hairline text-ink'}`}>
            {label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <input type="date" aria-label="From" className={input} value={dates[0]} onChange={(e) => { setRange(''); setDates([e.target.value, dates[1]]); setPage(1); }} />
        <input type="date" aria-label="To" className={input} value={dates[1]} onChange={(e) => { setRange(''); setDates([dates[0], e.target.value]); setPage(1); }} />
      </div>
      <input className={`${input} w-full`} placeholder="Bill, customer, phone, tag, HUID or item" aria-label="Search bills" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {pick('mode', 'Payment', [['', 'Any payment'], ['CASH', 'Cash'], ['UPI', 'UPI'], ['CARD', 'Card'], ['BANK', 'Bank'], ['UDHARI', 'Udhari']])}
        {pick('gst', 'GST', [['', 'GST and non-GST'], ['gst', 'GST only'], ['nongst', 'Non-GST only']])}
        {pick('metal', 'Metal', [['', 'All metals'], ['GOLD', 'Gold'], ['SILVER', 'Silver']])}
        {pick('status', 'Status', [['', 'Any status'], ['COMPLETED', 'Completed'], ['PARTIAL_RETURN', 'Part returned'], ['RETURNED', 'Returned'], ['CANCELLED', 'Cancelled']])}
      </div>

      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {!data && !error && <p className="text-sm text-text-muted">Loading…</p>}

      {totals && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-2">
          {[
            ['Sales value', money(totals.valueRupees), `${totals.bills} bills · average ${money(totals.averageRupees)}`],
            ['Received', money(totals.receivedRupees), totals.oldGoldRupees > 0 ? `old metal ${money(totals.oldGoldRupees)}` : ''],
            ['Still unpaid', money(totals.dueRupees), ''],
            ['Sold', `${totals.goldGrams.toFixed(3)} g gold`, `${totals.silverGrams.toFixed(3)} g silver`],
            ...(totals.profitRupees === null ? [] : [['Profit', money(totals.profitRupees), totals.profitUnknownBills > 0 ? `${totals.profitUnknownBills} bill(s): cost not known` : 'all bills costed']]),
          ].map(([label, value, note]) => (
            <div key={label} className="bg-surface-2 rounded-xl p-3 min-w-0">
              <span className="block text-xs text-text-muted">{label}</span>
              <span className="block text-lg font-medium text-ink tabular-nums break-words">{value}</span>
              <span className="block text-xs text-text-muted">{note}</span>
            </div>
          ))}
        </div>
      )}

      {tab === 'summary' && data?.breakdown ? (
        <div className="grid lg:grid-cols-2 gap-3">
          {chart('By day', data.breakdown.byDay.map((d: any) => ({ ...d, name: date(d.name).slice(0, 5) })))}
          {chart('By payment', data.breakdown.byPayment.map((d: any) => ({ ...d, name: words(d.name) })))}
          {chart('Top items', data.breakdown.byItem)}
          {chart('By staff', data.breakdown.byStaff)}
        </div>
      ) : (
        <>
          {data && bills.length === 0 && <p className="py-8 text-center text-sm text-text-muted">No bill matches. Change the dates or filters.</p>}
          <ul className="divide-y divide-hairline lg:hidden">
            {bills.map((b) => (
              <li key={b.id}>
                <button type="button" onClick={() => setOpenId(b.id)} className={`w-full py-3 flex items-start justify-between gap-3 text-left ${b.status === 'CANCELLED' ? 'line-through opacity-60' : ''}`}>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-ink break-words">{b.customer?.name ?? 'Walk-in'}</span>
                    <span className="block text-xs text-text-muted break-words">{b.invoiceNo} · {date(b.date)} · {b.items.map((i: any) => i.name).join(', ')}</span>
                  </span>
                  <span className="shrink-0 text-right text-sm text-ink tabular-nums">
                    {money(b.totalRupees)}
                    <span className={`block text-xs ${b.dueRupees > 0 ? 'text-danger' : 'text-text-muted'}`}>{badge(b)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <table className="hidden lg:table w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-text-muted border-b border-hairline">
                <th className="p-2">Bill</th><th className="p-2">Date</th><th className="p-2">Customer</th><th className="p-2">Items</th>
                <th className="p-2 text-right">Net g</th><th className="p-2 text-right">Total</th><th className="p-2">Payment</th><th className="p-2">Status</th>
                {totals?.profitRupees !== null && <th className="p-2 text-right">Profit</th>}
              </tr>
            </thead>
            <tbody>
              {bills.map((b) => (
                <tr key={b.id} className={`border-b border-hairline cursor-pointer hover:bg-surface-2 ${b.status === 'CANCELLED' ? 'line-through opacity-60' : ''}`} onClick={() => setOpenId(b.id)}>
                  <td className="p-2 whitespace-nowrap"><button type="button" className="text-link min-h-[44px]">{b.invoiceNo}</button></td>
                  <td className="p-2 whitespace-nowrap">{date(b.date)}</td>
                  <td className="p-2">{b.customer?.name ?? 'Walk-in'}</td>
                  <td className="p-2">{b.items.map((i: any) => i.name).join(', ')}</td>
                  <td className="p-2 text-right tabular-nums">{b.netGrams.toFixed(3)}</td>
                  <td className="p-2 text-right tabular-nums">{money(b.totalRupees)}</td>
                  <td className="p-2">{b.modes.map(words).join(', ')}</td>
                  <td className={`p-2 ${b.dueRupees > 0 ? 'text-danger' : ''}`}>{badge(b)}</td>
                  {totals?.profitRupees !== null && <td className="p-2 text-right tabular-nums">{b.profitRupees === null ? '—' : money(b.profitRupees)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
          {data?.pagination?.totalPages > 1 && (
            <div className="flex items-center justify-center gap-3">
              <button type="button" className={input} disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
              <span className="text-sm text-text-muted">Page {page} of {data.pagination.totalPages}</span>
              <button type="button" className={input} disabled={page >= data.pagination.totalPages} onClick={() => setPage(page + 1)}>Next</button>
            </div>
          )}
        </>
      )}

      {openId && <BillPanel saleId={openId} onClose={() => setOpenId(null)} onChanged={load} />}
    </div>
  );
}
