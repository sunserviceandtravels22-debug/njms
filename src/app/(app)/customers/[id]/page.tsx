'use client';
// Implements: FR-CUS-08 | Screen: S-21 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §29
import { LendingCard } from '@/components/customers/LendingCard';
import { HistoryLink } from '@/components/common/HistoryLink';
import { printDocument } from '@/lib/print';
import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, MessageCircle, Phone, Printer } from 'lucide-react';
import { Customer360Modal } from '@/components/customers/Customer360Modal';
import { BillPanel } from '@/components/sales/BillPanel';
import { Girvi360Modal } from '@/components/girvi/Girvi360Modal';
import { RecordPanel, type RecordEntry } from '@/components/customers/RecordPanel';
import { CustomerCharts } from '@/components/customers/CustomerCharts';

const TABS = [
  ['ALL', 'Timeline'],
  ['CHARTS', 'Charts'],
  ['SALE', 'Bills'],
  ['GIRVI', 'Girvi'],
  ['VENDOR', 'With financiers'],
  ['UDHARI', 'Udhari'],
  ['MONEY', 'Payments'],
  ['ORDER', 'Orders'],
  ['JANGAD', 'Jangad'],
  ['OLD_METAL', 'Old metal'],
  ['NOTES', 'Follow-ups'],
] as const;
type Tab = (typeof TABS)[number][0];

const money = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const date = (d: string) => d.split('-').reverse().join('/');
const action = 'min-h-[48px] inline-flex items-center justify-center gap-2 px-4 rounded-2xl border border-hairline text-sm font-medium text-ink';

export default function CustomerPage({ params }: { params: { id: string } }) {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('ALL');
  const [showProfile, setShowProfile] = useState(false);
  const [opened, setOpened] = useState<RecordEntry | null>(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const load = useCallback(() => {
    fetch(`/api/v1/customers/${params.id}/ledger`, { credentials: 'include' })
      .then((r) => r.json())
      .then((json) => (json.ok ? setData(json.data) : setError(json.error || 'Could not load')))
      .catch(() => setError('No connection'));
  }, [params.id]);

  useEffect(() => {
    load();
    const wanted = window.location.hash.slice(1) as Tab;
    if (TABS.some(([key]) => key === wanted)) setTab(wanted);
  }, [load]);

  if (error) return <p className="p-6 text-sm text-danger">{error}</p>;
  if (!data) return <p className="p-10 text-center text-sm text-text-muted">Loading customer…</p>;

  const { customer, money: m, entries, followUps, charts, facts } = data;
  const inDates = (e: any) => (!from || e.date >= from) && (!to || e.date <= to);
  const shown = entries.filter((e: any) => inDates(e) && (tab === 'ALL' || (tab === 'MONEY' ? e.kind.startsWith('MONEY') : e.kind === tab)));
  const count = (key: Tab) =>
    key === 'NOTES' ? followUps.length : key === 'CHARTS' ? null : entries.filter((e: any) => key === 'ALL' || (key === 'MONEY' ? e.kind.startsWith('MONEY') : e.kind === key)).length;
  const digits = String(customer.phone || '').replace(/\D/g, '').slice(-10);
  const due = m.netRupees > 0 ? ` Balance due: ${money(m.netRupees)}.` : '';
  const whatsapp = `https://wa.me/91${digits}?text=${encodeURIComponent(`Namaste ${customer.name} ji.${due} - Narayan Jewellers`)}`;

  return (
    <div data-print-area className="space-y-4 pb-24">
      <Link href="/customers" className="inline-flex min-h-[44px] items-center gap-2 text-sm text-link print:hidden">
        <ArrowLeft className="w-4 h-4" /> Customers
      </Link>

      <header className="flex items-start gap-3">
        {customer.photoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={customer.photoUrl} alt="" className="w-16 h-16 rounded-xl object-cover border border-hairline" />
        )}
        <div className="min-w-0">
          <h1 className="text-2xl font-medium text-ink break-words">{customer.name}</h1>
          <HistoryLink recordId={params.id} />
          <p className="text-sm text-text-muted break-words">
            {[customer.relation, customer.city, customer.phone].filter(Boolean).join(' · ')}
          </p>
          <p className="text-xs text-text-muted">
            {[customer.idProof, `Customer since ${date(customer.since)}`, `Bought ${money(m.boughtRupees)}`].filter(Boolean).join(' · ')}
          </p>
          {(m.overdueUdhari > 0 || m.overdueGirvi > 0) && (
            <p className="text-sm text-danger font-medium">
              ⚠ Overdue: {m.overdueUdhari} udhari, {m.overdueGirvi} girvi
            </p>
          )}
        </div>
      </header>

      <LendingCard customerId={params.id} />

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
        {[
          ['Girvi principal', money(m.girviPrincipalRupees)],
          ['Girvi interest today', money(m.girviInterestRupees)],
          [m.udhariInterestRupees > 0 ? 'Udhari with interest' : 'Udhari', money(m.udhariRupees)],
          ['Advance with us', money(m.advanceRupees)],
          [m.netRupees >= 0 ? 'Net to collect' : 'Net we owe', money(Math.abs(m.netRupees))],
        ].map(([label, value]) => (
          <div key={label} className="bg-surface-2 rounded-xl p-3">
            <span className="block text-xs text-text-muted">{label}</span>
            <span className="block text-lg font-medium text-ink tabular-nums">{value}</span>
          </div>
        ))}
      </div>
      <p className="text-sm text-text-muted">
        {facts.bills} bill(s){facts.bills > 0 && `, average ${money(facts.averageBillRupees)}, last on ${date(facts.lastBill)}`}
        {facts.onTimePct !== null && ` · paid ${facts.onTimePct}% of udhari on time`}
      </p>
      {m.metalCreditGrams > 0 && <p className="text-sm text-ink">Metal held for them: {m.metalCreditGrams.toFixed(3)} g fine</p>}

      <div className="flex flex-wrap gap-2 print:hidden">
        <Link href="/sales/pos" className="min-h-[48px] inline-flex items-center px-5 rounded-2xl bg-primary text-on-primary text-sm font-medium">
          New bill
        </Link>
        <Link href="/credit" className={action}>Take udhari payment</Link>
        <Link href="/girvi" className={action}>Girvi</Link>
        {digits.length === 10 && (
          <>
            <a href={`tel:${digits}`} className={action}><Phone className="w-4 h-4" /> Call</a>
            <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={action}>
              <MessageCircle className="w-4 h-4" /> WhatsApp
            </a>
          </>
        )}
        <button type="button" onClick={() => printDocument(`Statement ${customer.name}`)} className={action}><Printer className="w-4 h-4" /> Statement</button>
        <button type="button" onClick={() => setShowProfile(true)} className={action}>Profile, KYC and metal</button>
      </div>

      <div className="flex gap-1 overflow-x-auto border-b border-hairline print:hidden" role="tablist" aria-label="Customer records">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => {
              setTab(key);
              window.history.replaceState(null, '', `#${key}`);
            }}
            className={`min-h-[44px] shrink-0 px-3 text-sm border-b-2 ${tab === key ? 'border-ink text-ink font-medium' : 'border-transparent text-text-muted'}`}
          >
            {label}{count(key) === null ? '' : ` (${count(key)})`}
          </button>
        ))}
      </div>

      {tab !== 'NOTES' && tab !== 'CHARTS' && (
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <input type="date" aria-label="From" value={from} onChange={(e) => setFrom(e.target.value)} className="min-h-[44px] px-3 rounded-xl border border-hairline bg-canvas text-base" />
          <input type="date" aria-label="To" value={to} onChange={(e) => setTo(e.target.value)} className="min-h-[44px] px-3 rounded-xl border border-hairline bg-canvas text-base" />
          {(from || to) && <button type="button" onClick={() => { setFrom(''); setTo(''); }} className={action}>All dates</button>}
        </div>
      )}

      {tab === 'CHARTS' ? (
        <CustomerCharts charts={charts} />
      ) : tab === 'NOTES' ? (
        <ul className="divide-y divide-hairline">
          {followUps.length === 0 && <li className="py-6 text-center text-sm text-text-muted">No follow-ups recorded.</li>}
          {followUps.map((f: any, i: number) => (
            <li key={i} className="py-3">
              <span className="block text-sm text-ink">{f.note || f.outcome}</span>
              <span className="block text-xs text-text-muted">{date(f.date)} · {f.outcome.toLowerCase().replace(/_/g, ' ')}</span>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="divide-y divide-hairline">
          {shown.length === 0 && <li className="py-6 text-center text-sm text-text-muted">Nothing here yet.</li>}
          {shown.map((e: any, i: number) => {
            const body = (
              <span className="flex items-start justify-between gap-3 py-3">
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-ink break-words">{e.title}</span>
                  <span className="block text-xs text-text-muted break-words">{date(e.date)} · {e.detail}</span>
                </span>
                {e.rupees !== null && (
                  <span className={`shrink-0 text-sm font-medium tabular-nums ${e.kind === 'MONEY_IN' ? 'text-success' : e.kind === 'MONEY_OUT' ? 'text-danger' : 'text-ink'}`}>
                    {e.kind === 'MONEY_IN' ? '+ ' : e.kind === 'MONEY_OUT' ? '− ' : ''}{money(e.rupees)}
                  </span>
                )}
              </span>
            );
            return (
              <li key={i}>
                {e.ref ? (
                  <button type="button" onClick={() => setOpened(e)} className="block w-full text-left">{body}</button>
                ) : e.href ? (
                  <Link href={e.href} className="block">{body}</Link>
                ) : (
                  body
                )}
              </li>
            );
          })}
        </ul>
      )}

      {opened?.ref.type === 'sale' && <BillPanel saleId={opened.ref.id} onClose={() => setOpened(null)} onChanged={load} />}
      {opened?.ref.type === 'girvi' && <Girvi360Modal girviId={opened.ref.id} onClose={() => setOpened(null)} onRefresh={load} />}
      {opened && opened.ref.type !== 'sale' && opened.ref.type !== 'girvi' && (
        <RecordPanel entry={opened} customerName={customer.name} onClose={() => setOpened(null)} />
      )}

      {showProfile && (
        <Customer360Modal
          customerId={params.id}
          onClose={() => {
            setShowProfile(false);
            load();
          }}
        />
      )}
    </div>
  );
}
