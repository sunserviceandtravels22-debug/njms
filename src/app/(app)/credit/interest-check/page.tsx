'use client';
// Implements: FR-CRD-04 | Screen: S-40 | Doc: docs/plans/2026-12-29-part3-bills-receipts-khata-calculations.md §5
import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';

interface Row {
  id: string;
  creditNo: string;
  customer: string;
  principalRupees: number;
  interestNowRupees: number;
  interestNewRupees: number;
  changeRupees: number;
}

const money = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export default function InterestRuleCheckPage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    fetch('/api/v1/credit/interest-rule', { credentials: 'include' })
      .then((r) => r.json())
      .then((json) => (json.ok ? setRows(json.data) : setMessage(json.error || 'Could not load.')))
      .catch(() => setMessage('No connection.'));
  }, []);
  useEffect(load, [load]);

  const toggle = (id: string) =>
    setChosen((was) => {
      const next = new Set(was);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const change = async () => {
    if (!confirm(`Use the new interest rule on ${chosen.size} account(s)? The interest due on them changes from today.`)) return;
    setSaving(true);
    setMessage('');
    try {
      const res = await fetch('/api/v1/credit/interest-rule', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: [...chosen] }),
      });
      const json = await res.json();
      setMessage(json.ok ? `${json.count} account(s) changed.` : json.error || 'Could not save.');
      setChosen(new Set());
      load();
    } catch {
      setMessage('No connection. Nothing was changed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 pb-24">
      <Link href="/credit" className="inline-flex min-h-[44px] items-center text-sm text-link">← Udhari</Link>
      <h1 className="text-2xl font-medium text-ink">Interest rule check</h1>
      <p className="text-sm text-text-muted max-w-2xl">
        These accounts still use the earlier rule, where each payment restarted compounding. Compare the interest due today
        under both rules, then choose which accounts to change. New accounts already use the new rule.
      </p>
      {message && <p role="status" className="text-sm text-ink">{message}</p>}
      {rows === null ? (
        <p className="text-sm text-text-muted">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-text-muted">No open account is on the earlier rule.</p>
      ) : (
        <>
          <button
            type="button"
            onClick={() => setChosen(chosen.size === rows.length ? new Set() : new Set(rows.map((r) => r.id)))}
            className="min-h-[44px] px-4 rounded-2xl border border-hairline text-sm text-ink"
          >
            {chosen.size === rows.length ? 'Choose none' : 'Choose all'}
          </button>
          <ul className="divide-y divide-hairline">
            {rows.map((r) => (
              <li key={r.id}>
                <label className="flex items-start gap-3 py-3 cursor-pointer">
                  <input type="checkbox" checked={chosen.has(r.id)} onChange={() => toggle(r.id)} className="mt-1 h-5 w-5" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-ink break-words">{r.customer} · {r.creditNo}</span>
                    <span className="block text-xs text-text-muted">Principal due {money(r.principalRupees)}</span>
                  </span>
                  <span className="text-right text-sm tabular-nums">
                    <span className="block text-text-muted">now {money(r.interestNowRupees)}</span>
                    <span className="block font-medium text-ink">new {money(r.interestNewRupees)}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={change}
            disabled={saving || chosen.size === 0}
            className="min-h-[48px] px-5 rounded-2xl bg-primary text-on-primary text-sm font-medium disabled:opacity-50"
          >
            {saving ? 'Saving…' : `Change ${chosen.size} account(s)`}
          </button>
        </>
      )}
    </div>
  );
}
