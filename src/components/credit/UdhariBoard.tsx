// Implements: FR-CRD-09 | Screen: S-40 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §7.1, §7.2
// To collect, Customers and Receipts, above the full list of udhari.
'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { PaperButton } from '@/components/papers/PaperButton';

const rs = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
const dmy = (s: string) => s.split('-').reverse().join('/');
const field = 'min-h-[44px] px-3 rounded-xl border border-hairline bg-canvas text-base text-ink';
const button = 'min-h-[44px] px-3 rounded-xl border border-hairline text-sm text-ink disabled:opacity-40';
const tel = (p?: string | null) => p?.replace(/\D/g, '').slice(-10) ?? '';
const TABS = [['collect', 'To collect'], ['customers', 'Customers'], ['receipts', 'Receipts']] as const;
const STANDING: Record<string, string> = { GOOD: '✓ Good', WATCH: '● Watch', STOP: '▲ Stop' };

async function send(url: string, method: string, body: unknown) {
  const res = await fetch(url, { method, credentials: 'include', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() }, body: JSON.stringify(body) });
  const json = await res.json();
  if (!json.ok) alert(json.error);
  return json;
}

export function UdhariBoard({ onChanged }: { onChanged?: () => void }) {
  const [tab, setTab] = useState<(typeof TABS)[number][0] | null>('collect');
  const [search, setSearch] = useState('');
  const [locality, setLocality] = useState('');
  const [standing, setStanding] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<any>(null);
  // One message per customer: who has been sent to in this round
  const [sent, setSent] = useState<string[]>([]);

  const load = useCallback(async () => {
    if (!tab) return;
    const q = new URLSearchParams({ tab, search, locality, standing, page: String(page) });
    const json = await (await fetch(`/api/v1/credit/board?${q}`, { credentials: 'include' })).json();
    if (json.ok) setData({ tab, ...json.data });
  }, [tab, search, locality, standing, page]);

  useEffect(() => {
    const timer = setTimeout(() => load().catch(() => undefined), 300);
    return () => clearTimeout(timer);
  }, [load]);

  const collect = async (customerId: string, name: string, owed: number) => {
    const amount = window.prompt(`${name} pays how much? (due ${rs(owed)}, oldest first)`);
    if (!Number(amount)) return;
    const mode = window.prompt('Paid by CASH, UPI, BANK or CARD', 'CASH') ?? 'CASH';
    const json = await send('/api/v1/credit', 'POST', { customerId, amountRupees: Number(amount), paymentMode: mode.trim().toUpperCase() });
    if (json.ok) {
      alert(`${json.message}${json.data?.length ? `: ${json.data.map((r: any) => `${r.receiptNo} ${rs(r.rupees)}`).join(', ')}` : ''}`);
      load();
      onChanged?.();
    }
  };

  const plan = async (creditId: string) => {
    const each = window.prompt('Instalment amount in ₹ (0 to remove the plan)');
    if (each === null) return;
    const everyDays = Number(each) > 0 ? window.prompt('Every how many days?', '30') : '30';
    const start = Number(each) > 0 ? window.prompt('First one on (yyyy-mm-dd)', new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })) : '';
    const json = await send('/api/v1/credit/collect', 'PATCH', { creditId, instalmentRupees: Number(each), everyDays: Number(everyDays), start });
    if (json.ok) load();
  };

  const dispute = async (creditId: string, current: string | null) => {
    const note = window.prompt(current ? 'Clear the note to resume collecting' : 'What do they dispute?', current ?? '');
    if (note === null) return;
    const json = await send('/api/v1/credit/collect', 'PATCH', { creditId, disputedNote: note });
    if (json.ok) load();
  };

  const message = (name: string, amount: number) => `Namaste ${name} ji, ${rs(amount)} is due at Narayan Jewellers. Please visit or pay at your convenience.`;
  const ready = data && data.tab === tab;
  // All of one person's lines go in one message
  const perPerson = ready && tab === 'collect' ? [...new Map<string, any>(data.rows.map((r: any) => [r.customerId, { ...r, rupees: data.rows.filter((x: any) => x.customerId === r.customerId).reduce((n: number, x: any) => n + x.rupees, 0) }])).values()] : [];
  const nextToRemind = perPerson.find((p: any) => tel(p.phone) && !sent.includes(p.customerId));

  return (
    <section className="space-y-3 rounded-xl border border-hairline p-3" aria-label="Collecting udhari">
      <div className="flex gap-2 overflow-x-auto">
        {TABS.map(([key, label]) => (
          <button key={key} type="button" className={`${button} shrink-0 ${tab === key ? 'bg-ink text-white' : ''}`} aria-pressed={tab === key} onClick={() => { setTab(tab === key ? null : key); setPage(1); }}>
            {label}
          </button>
        ))}
      </div>
      {tab && (
        <div className="flex flex-wrap gap-2">
          <input className={`${field} flex-1 min-w-[10rem]`} placeholder="Name, phone or locality" aria-label="Search udhari" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
          {tab === 'collect' && ready && (
            <select className={field} value={locality} onChange={(e) => { setLocality(e.target.value); setPage(1); }} aria-label="Locality">
              <option value="">Every locality</option>
              {data.localities.map((l: string) => (
                <option key={l} value={l}>{l}</option>
              ))}
            </select>
          )}
          {tab === 'customers' && (
            <select className={field} value={standing} onChange={(e) => { setStanding(e.target.value); setPage(1); }} aria-label="Standing">
              <option value="">Any standing</option>
              <option value="STOP">Stop</option>
              <option value="WATCH">Watch</option>
              <option value="GOOD">Good</option>
            </select>
          )}
        </div>
      )}

      {tab && !ready && <p className="text-sm text-muted">Loading…</p>}

      {ready && tab === 'collect' && (
        <>
          <p className="text-sm text-muted">Late {rs(data.totals.late)} · today {rs(data.totals.today)} · this week {rs(data.totals.week)}</p>
          {nextToRemind && (
            <a className={`${button} inline-flex items-center`} href={`https://wa.me/91${tel(nextToRemind.phone)}?text=${encodeURIComponent(message(nextToRemind.customer, nextToRemind.rupees))}`} target="_blank" rel="noopener noreferrer" onClick={() => setSent([...sent, nextToRemind.customerId])}>
              Remind next: {nextToRemind.customer} ({perPerson.length - sent.length} left)
            </a>
          )}
          <ul className="divide-y divide-hairline">
            {data.rows.map((r: any) => (
              <li key={r.id} className="py-2 space-y-1">
                <p className="flex justify-between gap-3 text-sm text-ink">
                  <Link href={`/customers/${r.customerId}#UDHARI`} className="min-w-0 break-words text-link">{r.customer}</Link>
                  <span className="shrink-0">{rs(r.rupees)}</span>
                </p>
                <p className="text-xs text-muted">
                  {r.creditNo} · {r.daysLate > 0 ? `${r.daysLate} days late` : r.daysLate === 0 ? 'due today' : `due ${dmy(r.promiseDate)}`}
                  {r.locality ? ` · ${r.locality}` : ''}
                  {r.instalment ? ` · ${rs(r.instalment.each)} instalments, ${r.instalment.missed} missed` : ''}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={button} onClick={() => collect(r.customerId, r.customer, r.rupees)}>Collect</button>
                  {tel(r.phone) && <a className={`${button} inline-flex items-center`} href={`tel:${tel(r.phone)}`}>Call</a>}
                  <button type="button" className={button} onClick={() => plan(r.id)}>Instalments</button>
                  <button type="button" className={button} onClick={() => dispute(r.id, r.disputed)}>Disputed</button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      {ready && tab === 'customers' && (
        <>
          <p className="text-sm text-muted">{data.total} customer(s) · {rs(data.totalRupees)}</p>
          <ul className="divide-y divide-hairline">
            {data.rows.map((r: any) => (
              <li key={r.customerId} className="py-2 space-y-1">
                <p className="flex justify-between gap-3 text-sm text-ink">
                  <Link href={`/customers/${r.customerId}`} className="min-w-0 break-words text-link">{r.customer}</Link>
                  <span className="shrink-0">{rs(r.rupees)}</span>
                </p>
                <p className="text-xs text-muted">
                  <span className={r.standing === 'STOP' ? 'text-danger' : r.standing === 'WATCH' ? 'text-amber-700' : 'text-success'}>{STANDING[r.standing]}</span>
                  {r.reasons.length ? `: ${r.reasons.join(', ')}` : ''}
                </p>
                <p className="text-xs text-muted">
                  {r.entries} entr{r.entries === 1 ? 'y' : 'ies'} · oldest due {dmy(r.oldest)}{r.lastPaid ? ` · last paid ${dmy(r.lastPaid)}` : ''}
                  {r.girviValueRupees > 0 ? ` · girvi ${rs(r.girviDueRupees)} against ${rs(r.girviValueRupees)}` : ''}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={button} onClick={() => collect(r.customerId, r.customer, r.rupees)}>Collect</button>
                  <select className={button} value="" aria-label={`Set standing for ${r.customer}`} onChange={async (e) => { if (!e.target.value) return; const json = await send('/api/v1/credit/collect', 'PATCH', { customerId: r.customerId, standing: e.target.value }); if (json.ok) load(); }}>
                    <option value="">Set standing…</option>
                    <option value="GOOD">Good</option>
                    <option value="WATCH">Watch</option>
                    <option value="STOP">Stop</option>
                    <option value="AUTO">Let the app work it out</option>
                  </select>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      {ready && tab === 'receipts' && (
        <>
          <p className="text-sm text-muted">Since {dmy(data.from)} · received {rs(data.totalRupees)}</p>
          <ul className="divide-y divide-hairline">
            {data.rows.map((r: any) => (
              <li key={r.id} className="py-2 flex justify-between items-center gap-3">
                <span className={`min-w-0 text-sm ${r.reversed ? 'line-through text-muted' : 'text-ink'}`}>
                  <span className="block break-words">{r.customer} · {rs(r.rupees)}</span>
                  <span className="block text-xs text-muted">{dmy(r.date)} · {r.receiptNo ?? r.creditNo} · {r.mode.toLowerCase()}</span>
                </span>
                {!r.reversed && <PaperButton type="UDHARI_RECEIPT" recordId={r.id}>Receipt</PaperButton>}
              </li>
            ))}
          </ul>
        </>
      )}

      {ready && data.totalPages > 1 && (
        <div className="flex items-center justify-between gap-3">
          <button type="button" className={button} disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span className="text-sm text-muted">Page {data.page} of {data.totalPages}</span>
          <button type="button" className={button} disabled={page >= data.totalPages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
    </section>
  );
}
