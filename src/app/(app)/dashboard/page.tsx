'use client';
// Implements: FR-HOM-02 | Screen: S-02 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §4
// Today, Money and Business. Each figure appears once and links to where it comes from.
import { totalWeight } from '@/domain/weight';
import React, { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { DeliveryQueueWidget } from '@/components/dashboard/DeliveryQueueWidget';
import { Position, TodoList, useTodo } from '@/components/dashboard/TodayPanels';
import { Amount } from '@/components/ui/Amount';

type Tab = 'today' | 'money' | 'business';

const money = (p: string | number | null | undefined) =>
  p === null || p === undefined ? '—' : `${Number(p) < 0 ? '−' : ''}₹${Math.abs(Math.round(Number(p) / 100)).toLocaleString('en-IN')}`;
const monthName = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' });
const shortDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const box = 'rounded-xl border border-hairline p-3 min-w-0';
const button = 'min-h-[44px] inline-flex items-center px-4 rounded-xl border border-hairline text-sm text-ink';

function Tile({ label, paise, note, href }: { label: string; paise: string | number; note?: string; href: string }) {
  return (
    <Link href={href} className="block h-full bg-surface-2 rounded-xl p-3 min-w-0">
      <span className="block text-xs text-muted">{label}</span>
      <span className="block text-lg font-medium text-ink tabular-nums"><Amount paise={paise} /></span>
      {note && <span className="block text-xs text-muted">{note}</span>}
    </Link>
  );
}

function Row({ label, value, href }: { label: string; value: string; href?: string }) {
  const inner = (
    <>
      <span className="text-ink min-w-0 break-words">{label}</span>
      <span className="tabular-nums text-ink shrink-0">{value}</span>
    </>
  );
  const look = 'flex justify-between items-center gap-3 min-h-[44px] text-sm';
  return <li>{href ? <Link href={href} className={look}>{inner}</Link> : <span className={look}>{inner}</span>}</li>;
}

function useTab(tab: Tab) {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/v1/dashboard?tab=${tab}`, { credentials: 'include' });
      if (res.status === 401) return void (window.location.href = '/login');
      const json = await res.json();
      if (json.ok) {
        setData(json.data);
        setError('');
      } else setError(json.error);
    } catch {
      setError('No connection');
    }
  }, [tab]);
  useEffect(() => {
    load();
    window.addEventListener('njms-rates-updated', load);
    return () => window.removeEventListener('njms-rates-updated', load);
  }, [load]);
  return { data, error, load };
}

function Status({ error, load }: { error: string; load: () => void }) {
  return error ? (
    <p role="alert" className="text-sm text-danger">
      {error} <button type="button" className={button} onClick={load}>Try again</button>
    </p>
  ) : (
    <p className="text-sm text-muted">Loading…</p>
  );
}

function Today({ data, error, load }: ReturnType<typeof useTab>) {
  const todo = useTodo();
  if (!data) return <Status error={error} load={load} />;
  const r = data.rates;
  const perGram = (p: string | null) => (p ? money(p) : '—');
  const state = data.day.state === 'CLOSED' ? 'Day closed' : data.day.state === 'OPEN' ? 'Day open' : 'Day not opened';
  return (
    <div className="space-y-3">
      {(data.backupDaysAgo === null || data.backupDaysAgo >= 1) && (
        <Link href="/settings?section=data" className="block border border-danger rounded-xl px-3 py-2 text-sm text-danger">
          {data.backupDaysAgo === null ? 'No backup has been downloaded yet.' : `Last backup was ${data.backupDaysAgo} day(s) ago.`} Take one now →
        </Link>
      )}

      <section className={`${box} flex items-center justify-between gap-3`}>
        <span className="min-w-0">
          <span className="block text-base font-medium text-ink">{state}</span>
          {data.day.unclosed > 0 && <span className="block text-xs text-danger">{data.day.unclosed} earlier day(s) not closed</span>}
        </span>
        <Link href="/daily-close" className={button}>{data.day.state === 'NOT_OPENED' ? 'Open' : data.day.state === 'OPEN' ? 'Close' : 'View'}</Link>
      </section>

      <button type="button" onClick={() => window.dispatchEvent(new CustomEvent('njms-open-rates'))} className="w-full min-h-[44px] flex flex-wrap items-center gap-x-3 px-3 rounded-xl border border-hairline text-sm text-ink text-left">
        {r ? (
          <>
            <span>24K {perGram(r.gold24Paise)}/g</span>
            <span>22K {perGram(r.gold22Paise)}/g</span>
            <span>Silver {perGram(r.silverPaise)}/g</span>
            {!r.isToday && <span className="text-danger">from {shortDay(r.date)}</span>}
          </>
        ) : (
          <span className="text-danger">No metal rate yet</span>
        )}
        <span className="ml-auto text-link">Change</span>
      </button>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        <Tile label="Money received today" paise={Number(data.cashPaise) + Number(data.digitalPaise)} note={`Cash ${money(data.cashPaise)} · other ${money(data.digitalPaise)}`} href="/cashbook" />
        <Tile label="Sold today" paise={data.salesPaise} note={`${data.bills} bill(s)`} href="/sales" />
        {data.profit && (
          <Tile label="Profit on sales today" paise={data.profit.paise} note={data.profit.unknownBills ? `${data.profit.unknownBills} bill(s) without cost` : undefined} href="/reports/profit" />
        )}
        <Tile label="Udhari to collect" paise={data.toCollectPaise} note={`${data.toCollectCount} due or late`} href="/credit" />
      </div>

      <TodoList todo={todo} />
      <DeliveryQueueWidget />
    </div>
  );
}

function Money() {
  const { data, error, load } = useTab('money');
  const todo = useTodo();
  if (!data) return <Status error={error} load={load} />;
  return (
    <div className="grid lg:grid-cols-2 gap-3">
      <section className={box}>
        <h2 className="text-base font-medium text-ink">Money now</h2>
        <ul className="divide-y divide-hairline">
          <Row label="Cash in drawer" value={money(data.cashPaise)} href="/cashbook" />
          <Row label="In the bank" value={money(data.bankPaise)} href="/cashbook" />
          {data.banks.map((b: any) => (
            <Row key={b.name} label={`  ${b.name}`} value={money(b.paise)} />
          ))}
          <Row label="UPI and card on the way" value={money(data.awaitingPaise)} href="/cashbook" />
        </ul>
      </section>
      <section className={box}>
        <h2 className="text-base font-medium text-ink">Due in the next 7 days, and late</h2>
        {data.due.length === 0 && <p className="py-3 text-sm text-muted">Nothing is due.</p>}
        <ul className="divide-y divide-hairline">
          {data.due.slice(0, 15).map((d: any) => (
            <Row key={d.key} label={`${shortDay(d.date)} · ${d.label}`} value={money(d.paise)} href={d.href} />
          ))}
        </ul>
        {data.due.length > 15 && <p className="text-xs text-muted">and {data.due.length - 15} more in Udhari and Girvi</p>}
      </section>
      <Position todo={todo} />
    </div>
  );
}

function Business() {
  const { data, error, load } = useTab('business');
  if (!data) return <Status error={error} load={load} />;
  const [last, now] = data.months.slice(-2);
  const top = Math.max(1, ...data.months.map((m: any) => Math.abs(Number(m.grossPaise))));
  const compare: [string, string][] = [['Sales', 'salesPaise'], ['Profit on sales', 'grossPaise'], ['Expenses', 'expensesPaise'], ['Net profit', 'netPaise']];
  return (
    <div className="grid lg:grid-cols-2 gap-3">
      {data.unknownBills > 0 && (
        <Link href="/reports/profit" className="lg:col-span-2 block border border-danger rounded-xl px-3 py-2 text-sm text-danger">
          {data.unknownBills} bill(s) in six months have no cost, so profit leaves them out. Enter the costs →
        </Link>
      )}
      <section className={box}>
        <h2 className="text-base font-medium text-ink">This month and last</h2>
        <table data-nostack className="w-full text-sm">
          <thead>
            <tr className="text-xs text-muted">
              <th className="text-left font-normal py-1" />
              <th className="text-right font-normal">{monthName(now.month)}</th>
              <th className="text-right font-normal">{monthName(last.month)}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline">
            {compare.map(([label, key]) => (
              <tr key={key}>
                <td className="py-2 text-ink">{label}</td>
                <td className="text-right tabular-nums text-ink">{money(now[key])}</td>
                <td className="text-right tabular-nums text-muted">{money(last[key])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className={box}>
        <h2 className="text-base font-medium text-ink">Profit on sales, six months</h2>
        <ul className="space-y-2 pt-2">
          {data.months.map((m: any) => (
            <li key={m.month} className="flex items-center gap-2 text-sm">
              <span className="w-14 text-muted shrink-0">{monthName(m.month)}</span>
              <span className="flex-1 h-3 rounded bg-surface-2 overflow-hidden">
                <span className={`block h-full ${Number(m.grossPaise) < 0 ? 'bg-danger' : 'bg-ink'}`} style={{ width: `${(Math.abs(Number(m.grossPaise)) / top) * 100}%` }} />
              </span>
              <span className="w-24 text-right tabular-nums text-ink shrink-0">{money(m.grossPaise)}</span>
            </li>
          ))}
        </ul>
      </section>
      <section className={box}>
        <h2 className="text-base font-medium text-ink">Best sellers this month</h2>
        {data.categories.length === 0 && <p className="py-3 text-sm text-muted">No sales yet this month.</p>}
        <ul className="divide-y divide-hairline">
          {data.categories.map((c: any) => (
            <Row key={c.name} label={`${c.name} · ${totalWeight(c.mg / 1000)}`} value={money(c.paise)} />
          ))}
        </ul>
      </section>
      <section className={box}>
        <h2 className="text-base font-medium text-ink">Slow stock</h2>
        <ul className="divide-y divide-hairline">
          <Row label={`Pieces unsold for over ${data.slow.days} days`} value={String(data.slow.count)} href="/reports/all#stock-ageing" />
          <Row label="Their recorded cost" value={money(data.slow.costPaise)} />
        </ul>
      </section>
    </div>
  );
}

function Dashboard() {
  const params = useSearchParams();
  const [tab, setTab] = useState<Tab>('today');
  const today = useTab('today');
  const askRate = params.get('rate');
  useEffect(() => {
    if (askRate) window.dispatchEvent(new CustomEvent('njms-open-rates'));
  }, [askRate]);
  const tabs: [Tab, string][] = [
    ['today', 'Today'],
    ...(today.data?.seesMoney ? ([['money', 'Money']] as [Tab, string][]) : []),
    ...(today.data?.seesCost ? ([['business', 'Business']] as [Tab, string][]) : []),
  ];
  return (
    <div className="max-w-5xl mx-auto space-y-3 pb-24">
      <h1 className="text-2xl font-medium text-ink">Dashboard</h1>
      {tabs.length > 1 && (
        <div role="tablist" className="flex gap-2">
          {tabs.map(([key, label]) => (
            <button key={key} role="tab" type="button" aria-selected={tab === key} onClick={() => setTab(key)} className={`flex-1 sm:flex-none min-h-[44px] px-4 rounded-full border text-sm ${tab === key ? 'bg-ink text-canvas border-ink' : 'border-hairline text-ink'}`}>
              {label}
            </button>
          ))}
        </div>
      )}
      {tab === 'today' && <Today {...today} />}
      {tab === 'money' && <Money />}
      {tab === 'business' && <Business />}
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<p className="p-4 text-sm text-muted">Loading…</p>}>
      <Dashboard />
    </Suspense>
  );
}
