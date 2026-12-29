// Implements: FR-INV-05 | Screen: S-20 | Doc: docs/plans/2026-12-29-part5-inventory.md §2.1, §2.5
// Overview, categories, ageing, movements and the stock check.
import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import type { StockTab } from '@/app/(app)/inventory/page';
import { monthStart, todayInIndia } from '@/domain/dates';

const card = 'bg-surface-2 rounded-xl p-3 min-w-0';
const input = 'min-h-[44px] px-3 rounded-xl border border-hairline bg-canvas text-base text-ink';
const money = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
const words = (s: string) => s.toLowerCase().replace(/_/g, ' ');
const date = (d: string) => d.split('-').reverse().join('/');

export function OverviewTabs({ tab, open }: { tab: StockTab; open: (t: StockTab, f?: Record<string, string>) => void }) {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const [range, setRange] = useState(() => ({ from: monthStart(todayInIndia()), to: todayInIndia() }));

  const load = useCallback(() => {
    fetch(`/api/v1/inventory/overview?from=${range.from}&to=${range.to}`, { credentials: 'include' })
      .then((r) => r.json())
      .then((j) => (j.ok ? setData(j.data) : setError(j.error || 'Could not load')))
      .catch(() => setError('No connection'));
  }, [range]);
  useEffect(load, [load]);

  if (tab === 'count') return <StockCheck />;
  if (error) return <p role="alert" className="text-sm text-danger">{error}</p>;
  if (!data) return <p className="text-sm text-text-muted">Loading…</p>;
  const { totals, places, categories, ageing, attention, movements } = data;

  const figure = (label: string, value: string) => (
    <div key={label} className={card}>
      <span className="block text-xs text-text-muted">{label}</span>
      <span className="block text-lg font-medium text-ink tabular-nums break-words">{value}</span>
    </div>
  );
  const rowButton = (key: string, left: string, right: string, onClick: () => void, warn?: boolean) => (
    <li key={key}>
      <button type="button" onClick={onClick} className="w-full min-h-[48px] flex items-center justify-between gap-3 text-left text-sm">
        <span className={`min-w-0 break-words ${warn ? 'text-danger' : 'text-ink'}`}>{left}</span>
        <span className="shrink-0 tabular-nums text-text-muted">{right}</span>
      </button>
    </li>
  );

  if (tab === 'overview') {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-2">
          {figure('Pieces', String(totals.pieces))}
          {figure('Gold fine', `${totals.goldFineGrams.toFixed(3)} g`)}
          {figure('Silver fine', `${totals.silverFineGrams.toFixed(3)} g`)}
          {totals.costRupees !== null && figure('Cost', money(totals.costRupees))}
          {totals.costRupees !== null && figure('Value today', totals.valueRupees === null ? 'Set today’s rate' : money(totals.valueRupees))}
        </div>
        <section>
          <h2 className="text-base font-medium text-ink">Where it is</h2>
          <ul className="divide-y divide-hairline">
            {places.map((p: any) => rowButton(p.key, words(p.key), `${p.pieces} pcs · ${p.netGrams.toFixed(3)} g`, () => open('items', { status: p.key })))}
          </ul>
        </section>
        <section>
          <h2 className="text-base font-medium text-ink">Needs attention</h2>
          <ul className="divide-y divide-hairline">
            {rowButton('photo', 'Items without a photo', String(attention.noPhoto), () => open('items', { missing: 'photo' }))}
            {rowButton('huid', 'Gold items without HUID', String(attention.noHuid), () => open('items', { missing: 'huid', metal: 'GOLD' }))}
            {totals.costRupees !== null && rowButton('cost', 'Items without a cost (profit not known)', String(attention.noCost), () => open('items', { missing: 'cost' }))}
            {rowButton('old', 'In stock over a year', String(attention.old), () => open('items', { olderThan: '365' }))}
          </ul>
        </section>
      </div>
    );
  }

  if (tab === 'categories') {
    return (
      <ul className="divide-y divide-hairline">
        {categories.length === 0 && <li className="py-6 text-center text-sm text-text-muted">No stock yet.</li>}
        {categories.map((c: any) =>
          rowButton(c.key, `${c.category} · ${words(c.metal)}${c.low ? ' · running low' : ''}`, `${c.pieces} pcs · ${c.netGrams.toFixed(3)} g`, () => open('items', { category: c.category, metal: c.metal }), c.low),
        )}
      </ul>
    );
  }

  if (tab === 'ageing') {
    return (
      <ul className="divide-y divide-hairline">
        {ageing.map((a: any) =>
          rowButton(a.key, a.label, `${a.pieces} pcs · ${a.netGrams.toFixed(3)} g${a.costRupees === null ? '' : ` · ${money(a.costRupees)}`}`, () =>
            open('items', a.key === 'old' ? { olderThan: '365', sort: 'oldest' } : { sort: 'oldest' }),
          ),
        )}
      </ul>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <input type="date" aria-label="From" className={input} value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} />
        <input type="date" aria-label="To" className={input} value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} />
      </div>
      <div className="grid sm:grid-cols-2 gap-2">
        {movements.summary.map((s: any) => (
          <div key={s.metal} className={card}>
            <span className="block text-sm font-medium text-ink">{s.metal === 'GOLD' ? 'Gold' : 'Silver'}</span>
            <span className="block text-xs text-text-muted">Opening {s.openingPieces} pcs · {s.openingGrams.toFixed(3)} g</span>
            <span className="block text-xs text-text-muted">Change {s.changePieces} pcs · {s.changeGrams.toFixed(3)} g</span>
            <span className="block text-sm text-ink">Closing {s.closingPieces} pcs · {s.closingGrams.toFixed(3)} g</span>
          </div>
        ))}
      </div>
      <ul className="divide-y divide-hairline">
        {movements.rows.length === 0 && <li className="py-6 text-center text-sm text-text-muted">Nothing moved in these dates.</li>}
        {movements.rows.map((m: any) => (
          <li key={m.id}>
            <Link href={`/inventory/${m.itemId}`} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
              <span className="min-w-0 text-ink break-words">{date(m.date)} · {words(m.type)} · {m.name} ({m.tagNo})</span>
              <span className="tabular-nums text-text-muted">{m.pieces > 0 ? '+' : ''}{m.pieces} pcs · {m.netGrams > 0 ? '+' : ''}{m.netGrams.toFixed(3)} g</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Scan every tag; at the end the pieces not seen are named. */
function StockCheck() {
  const [audit, setAudit] = useState<any>(null);
  const [tag, setTag] = useState('');
  const [log, setLog] = useState<string[]>([]);
  const [missing, setMissing] = useState<any[] | null>(null);

  const call = async (body: Record<string, unknown>) => {
    const res = await fetch('/api/v1/inventory/audit/cycle', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return res.json();
  };

  const start = async () => {
    const json = await call({ action: 'START' });
    if (!json.ok) return alert(json.error);
    setAudit(json.data);
    setLog([]);
    setMissing(null);
  };

  const scan = async (e: React.FormEvent) => {
    e.preventDefault();
    const barcode = tag.trim();
    if (!barcode) return;
    setTag('');
    const json = await call({ action: 'SCAN_TAG', auditId: audit.id, barcode });
    setLog((l) => [`${barcode}: ${json.ok ? json.message : json.error}`, ...l]);
  };

  const finish = async () => {
    if (!confirm('Finish the count? Pieces not scanned will be listed as missing.')) return;
    const json = await call({ action: 'COMPLETE', auditId: audit.id });
    if (!json.ok) return alert(json.error);
    setMissing(json.missingItems ?? []);
    setAudit(null);
  };

  return (
    <div className="space-y-3">
      {!audit && (
        <button type="button" onClick={start} className="min-h-[48px] px-5 rounded-2xl bg-primary text-on-primary text-sm font-medium">
          Start a stock check
        </button>
      )}
      {audit && (
        <>
          <p className="text-sm text-ink">{audit.auditNo}: {audit.expectedTags} items expected, {log.length} scanned.</p>
          <form onSubmit={scan} className="flex gap-2">
            <input autoFocus value={tag} onChange={(e) => setTag(e.target.value)} placeholder="Scan or type a tag" aria-label="Tag" className={`${input} flex-1 min-w-0`} />
            <button className={input}>Count</button>
          </form>
          <button type="button" onClick={finish} className={input}>Finish</button>
          <ul className="text-sm text-text-muted">{log.map((line, i) => <li key={i} className="py-1">{line}</li>)}</ul>
        </>
      )}
      {missing && (
        <div>
          <h2 className="text-base font-medium text-ink">{missing.length === 0 ? 'Everything was found.' : `${missing.length} not found`}</h2>
          <ul className="divide-y divide-hairline">
            {missing.map((m) => (
              <li key={m.id}>
                <Link href={`/inventory/${m.id}`} className="block py-2 text-sm text-ink">{m.tagNo} · {m.name} · {(m.netWeightMg / 1000).toFixed(3)} g</Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
