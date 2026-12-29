// Implements: FR-CSH-03 | Screen: S-50 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §9
// Money not yet in the bank: UPI and card receipts on their way, and every cheque waiting to clear.
import React, { useCallback, useEffect, useState } from 'react';
import { MoneyInput } from '@/components/ui/MoneyInput';

interface Receipt { id: string; date: string; mode: string; amountPaise: string; utr: string | null; ref: string }
interface Cheque { id: string; creditId: string | null; date: string; chequeNo: string; party: string; direction: string; amountPaise: string }

const money = (p: string) => `₹${(Number(p) / 100).toLocaleString('en-IN')}`;
const button = 'min-h-[44px] px-3 rounded-xl border border-hairline text-sm text-ink disabled:opacity-50';

export default function Waiting({ version, onChanged }: { version: number; onChanged: () => void }) {
  const [data, setData] = useState<{ waiting: Receipt[]; cheques: Cheque[] } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [charge, setCharge] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    try {
      const json = await (await fetch('/api/v1/cashbook/reconcile', { credentials: 'include' })).json();
      if (json.ok) setData(json.data);
    } catch {
      setMessage('No connection.');
    }
  }, []);
  useEffect(() => {
    load();
  }, [load, version]);

  const send = async (body: object) => {
    setBusy(true);
    setMessage('');
    try {
      const res = await fetch('/api/v1/cashbook/reconcile', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      setMessage(json.ok ? json.message : json.error);
      if (json.ok) {
        setOpen(null);
        setCharge('');
        await load();
        onChanged();
      }
    } catch {
      setMessage('No connection. Nothing was changed.');
    } finally {
      setBusy(false);
    }
  };

  if (!data || (!data.waiting.length && !data.cheques.length)) {
    return message ? <p role="status" className="text-sm text-ink">{message}</p> : null;
  }

  return (
    <section className="rounded-xl border border-hairline p-3 space-y-2">
      <h2 className="text-base font-medium text-ink">Waiting to reach the bank</h2>
      {message && <p role="status" className="text-sm text-ink">{message}</p>}
      <ul className="divide-y divide-hairline">
        {data.cheques.map((c) => (
          <li key={c.id} className="py-2 flex flex-wrap items-center gap-2">
            <span className="flex-1 min-w-[160px] text-sm text-ink">
              Cheque {c.chequeNo} · {money(c.amountPaise)}
              <span className="block text-xs text-muted">{c.direction === 'OUT' ? 'Given to' : 'From'} {c.party} · {c.date}</span>
            </span>
            <button type="button" disabled={busy} className={button} onClick={() => send({ action: 'CHEQUE', id: c.id, creditId: c.creditId, status: 'CLEARED' })}>Cleared</button>
            <button type="button" disabled={busy} className={button} onClick={() => send({ action: 'CHEQUE', id: c.id, creditId: c.creditId, status: 'BOUNCED' })}>Bounced</button>
          </li>
        ))}
        {data.waiting.map((r) => (
          <li key={r.id} className="py-2 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex-1 min-w-[160px] text-sm text-ink">
                {r.mode} · {money(r.amountPaise)}
                <span className="block text-xs text-muted">{r.date}{r.utr ? ` · ${r.utr}` : ''}</span>
              </span>
              {open !== r.id && (
                <button type="button" className={button} onClick={() => { setOpen(r.id); setCharge(''); }}>Reached bank</button>
              )}
            </div>
            {open === r.id && (
              <div className="flex flex-wrap items-end gap-2">
                <label className="flex-1 min-w-[160px] text-xs text-muted space-y-1">
                  <span>Charge kept by the gateway (if any)</span>
                  <MoneyInput value={charge} onValue={setCharge} words={false} aria-label="Gateway charge" />
                </label>
                <button type="button" disabled={busy} className={button} onClick={() => send({ action: 'SETTLE', id: r.id, chargeRupees: charge })}>Confirm</button>
                <button type="button" className={button} onClick={() => setOpen(null)}>Not yet</button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
