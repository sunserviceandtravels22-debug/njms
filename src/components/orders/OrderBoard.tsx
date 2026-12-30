// Implements: FR-ORD-06 | Screen: S-60 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §9.2
// To do, Karigars and Delivered, above the list of orders.
'use client';

import React, { useCallback, useEffect, useState } from 'react';

const rs = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
const dmy = (s: string) => s.split('-').reverse().join('/');
const button = 'min-h-[44px] px-3 rounded-xl border border-hairline text-sm text-ink';
const TABS = [['todo', 'To do'], ['karigars', 'Karigars'], ['delivered', 'Delivered']] as const;
const STAGES = [['BOOKED', 'Booked'], ['METAL_ISSUED', 'With karigar'], ['IN_PRODUCTION', 'Being made'], ['HALLMARKING', 'Hallmark or polish'], ['READY_IN_SHOP', 'Ready']] as const;

export function OrderBoard({ onChanged }: { onChanged: () => void }) {
  const [tab, setTab] = useState<(typeof TABS)[number][0] | null>('todo');
  const [data, setData] = useState<{ tab: string; rows: any[] } | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!tab) return;
    const json = await (await fetch(`/api/v1/orders/board?tab=${tab}`, { credentials: 'include' })).json();
    if (json.ok) {
      setData({ tab, rows: json.data });
      setError('');
    } else setError(json.error);
  }, [tab]);

  useEffect(() => {
    load().catch(() => setError('No connection'));
  }, [load]);

  const send = async (id: string, body: Record<string, unknown>) => {
    const res = await fetch(`/api/v1/orders/custom/${id}/progress`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() }, body: JSON.stringify(body) });
    const json = await res.json();
    if (!json.ok) return alert(json.error);
    load();
    onChanged();
  };

  const advance = (id: string) => {
    const amount = window.prompt('Further advance, ₹');
    if (!Number(amount)) return;
    const mode = window.prompt('Paid by CASH, UPI, BANK or CARD', 'CASH') ?? 'CASH';
    send(id, { advanceRupees: Number(amount), paymentMode: mode.trim().toUpperCase() });
  };
  const move = (id: string, current: string) => {
    const promiseDate = window.prompt('New delivery date (yyyy-mm-dd)', current);
    if (!promiseDate || promiseDate === current) return;
    const reason = window.prompt('Why is it moving?');
    if (reason?.trim()) send(id, { promiseDate, reason });
  };

  const ready = data && data.tab === tab;

  return (
    <section className="rounded-xl border border-hairline p-3 space-y-3" aria-label="Order work">
      <div className="flex gap-2 overflow-x-auto">
        {TABS.map(([key, label]) => (
          <button key={key} type="button" className={`${button} shrink-0 ${tab === key ? 'bg-ink text-white' : ''}`} aria-pressed={tab === key} onClick={() => setTab(tab === key ? null : key)}>
            {label}
          </button>
        ))}
      </div>
      {error && tab && <p className="text-sm text-muted">{error}</p>}
      {tab && !ready && !error && <p className="text-sm text-muted">Loading…</p>}

      {ready && tab === 'todo' && (
        data.rows.length === 0 ? (
          <p className="text-sm text-muted">No orders are open.</p>
        ) : (
          ['Late', 'Ready, not collected', 'Due within 7 days', 'Later'].map((group) => {
            const rows = data.rows.filter((r) => r.group === group);
            return rows.length === 0 ? null : (
              <div key={group}>
                <h3 className={`text-sm font-medium ${group === 'Late' ? 'text-danger' : 'text-ink'}`}>{group} ({rows.length})</h3>
                <ul className="divide-y divide-hairline">
                  {rows.map((r) => (
                    <li key={r.id} className="py-2 space-y-1">
                      <p className="text-sm text-ink break-words">{r.customer} · {r.title}</p>
                      <p className="text-xs text-muted">{r.orderNo} · promised {dmy(r.promised)} · advance {rs(r.advance)}</p>
                      <div className="flex flex-wrap gap-2">
                        <select className={button} value={r.status} aria-label={`Stage of ${r.orderNo}`} onChange={(e) => send(r.id, { stage: e.target.value })}>
                          {STAGES.map(([k, l]) => (
                            <option key={k} value={k}>{l}</option>
                          ))}
                        </select>
                        <button type="button" className={button} onClick={() => advance(r.id)}>Take advance</button>
                        <button type="button" className={button} onClick={() => move(r.id, r.promised)}>Move date</button>
                        {r.phone && <a className={`${button} inline-flex items-center`} href={`tel:${r.phone}`}>Call</a>}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })
        )
      )}

      {ready && tab === 'karigars' &&
        (data.rows.length === 0 ? (
          <p className="text-sm text-muted">No work has been given out.</p>
        ) : (
          data.rows.map((k) => (
            <details key={k.name} className="border-b border-hairline">
              <summary className="min-h-[52px] flex justify-between items-center gap-3 text-sm text-ink cursor-pointer">
                <span className="min-w-0 break-words">{k.name} · {k.jobsOpen} open</span>
                <span className="shrink-0">{k.metalInHandGrams.toFixed(3)} g with them</span>
              </summary>
              <p className="text-xs text-muted">Labour paid {rs(k.labourPaid)} · loss {k.lossGrams.toFixed(3)} g{k.overAllowance ? ` · over allowance ${k.overAllowance} time(s)` : ''}</p>
              <ul className="divide-y divide-hairline text-sm">
                {k.jobs.map((j: any) => (
                  <li key={j.id} className="py-1 flex justify-between gap-3">
                    <span className={`min-w-0 break-words ${j.late ? 'text-danger' : 'text-ink'}`}>{j.orderNo} · {j.title} · {j.status === 'RECONCILED' ? 'returned' : `due ${dmy(j.due)}`}</span>
                    <span className="shrink-0 text-muted">{j.grams.toFixed(3)} g</span>
                  </li>
                ))}
              </ul>
            </details>
          ))
        ))}

      {ready && tab === 'delivered' && (
        <ul className="divide-y divide-hairline">
          {data.rows.length === 0 && <li className="text-sm text-muted">Nothing delivered yet.</li>}
          {data.rows.map((r) => (
            <li key={r.id} className="py-2">
              <p className="flex justify-between gap-3 text-sm text-ink">
                <span className="min-w-0 break-words">{r.customer} · {r.title}</span>
                <span className="shrink-0">{rs(r.billed)}</span>
              </p>
              <p className="text-xs text-muted">
                {r.orderNo} · metal {rs(r.metalCost)} · labour {rs(r.labour)} · {r.profit === null ? 'profit not known: no cost recorded' : `profit about ${rs(r.profit)}`}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
