// Implements: FR-HOM-02 | Screen: S-02 | Doc: docs/plans/2026-12-29-part6-dashboard.md §3.2, §3.4, §5
import React, { useEffect, useState } from 'react';
import Link from 'next/link';

const money = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
const DOT = { 1: 'bg-danger', 2: 'bg-sig-yellow', 3: 'bg-sig-mint' } as const;

/** Lines put off until tomorrow are remembered on this device. */
const snoozed = (): Record<string, string> => {
  try {
    return JSON.parse(localStorage.getItem('todo.snoozed') ?? '{}');
  } catch {
    return {};
  }
};

export default function TodayPanels() {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const [all, setAll] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [later, setLater] = useState<Record<string, string>>({});
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

  const load = () =>
    fetch('/api/v1/dashboard/todo', { credentials: 'include' })
      .then((r) => r.json())
      .then((j) => (j.ok ? setData(j.data) : setError(j.error || 'Could not load')))
      .catch(() => setError('No connection'));

  useEffect(() => {
    load();
    setLater(snoozed());
    setHidden(localStorage.getItem('dashboard.hidden') === '1');
    const timer = setInterval(load, 5 * 60_000);
    return () => clearInterval(timer);
  }, []);

  if (error) return <p role="alert" className="text-sm text-danger">{error}</p>;
  if (!data) return <p className="text-sm text-text-muted">Loading today’s list…</p>;

  const list = data.todo.filter((t: any) => later[t.key] !== today);
  const shown = all ? list : list.slice(0, 10);
  const snooze = (key: string) => {
    const next = { ...later, [key]: today };
    setLater(next);
    localStorage.setItem('todo.snoozed', JSON.stringify(next));
  };
  const amount = (n: number) => (hidden ? '••••' : money(n));
  const side = (title: string, rows: any[], extra?: string) => (
    <div className="min-w-0">
      <h3 className="text-xs text-text-muted">{title}</h3>
      <ul className="divide-y divide-hairline">
        {rows.map((r) => (
          <li key={r.label}>
            <Link href={r.href} className="flex justify-between gap-3 min-h-[44px] items-center text-sm">
              <span className="text-ink">{r.label}</span>
              <span className="tabular-nums text-ink">{amount(r.rupees)}</span>
            </Link>
          </li>
        ))}
      </ul>
      {extra && <p className="text-xs text-text-muted">{extra}</p>}
    </div>
  );

  return (
    <div className="grid lg:grid-cols-2 gap-3">
      <section className="rounded-xl border border-hairline p-3 min-w-0">
        <h2 className="text-base font-medium text-ink">To do today ({list.length})</h2>
        {list.length === 0 && <p className="py-4 text-sm text-text-muted">Nothing is waiting.</p>}
        <ul className="divide-y divide-hairline">
          {shown.map((t: any) => (
            <li key={t.key} className="py-2 flex flex-wrap items-center gap-2">
              <span aria-hidden className={`h-2.5 w-2.5 rounded-full shrink-0 ${DOT[t.urgency as 1 | 2 | 3]}`} />
              <span className="flex-1 min-w-0">
                <span className="block text-sm text-ink break-words">{t.title}</span>
                <span className="block text-xs text-text-muted break-words">{t.detail}</span>
              </span>
              {t.phone && <a href={`tel:${t.phone}`} className="min-h-[44px] inline-flex items-center text-sm text-link">Call</a>}
              <Link href={t.href} className="min-h-[44px] inline-flex items-center px-3 rounded-2xl border border-hairline text-sm text-ink">{t.action}</Link>
              <button type="button" onClick={() => snooze(t.key)} className="min-h-[44px] text-xs text-text-muted" aria-label={`Hide until tomorrow: ${t.title}`}>Later</button>
            </li>
          ))}
        </ul>
        {list.length > 10 && (
          <button type="button" onClick={() => setAll(!all)} className="min-h-[44px] text-sm text-link">{all ? 'Show less' : `See all ${list.length}`}</button>
        )}
      </section>

      {data.position && (
        <section className="rounded-xl border border-hairline p-3 min-w-0 space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-medium text-ink">Where you stand</h2>
            <button
              type="button"
              onClick={() => {
                setHidden(!hidden);
                localStorage.setItem('dashboard.hidden', hidden ? '0' : '1');
              }}
              className="min-h-[44px] text-sm text-link"
            >
              {hidden ? 'Show amounts' : 'Hide amounts'}
            </button>
          </div>
          {side('Owed to you', data.position.owedToYou)}
          {side(
            'You owe',
            data.position.youOwe,
            `Metal owed to wholesalers: ${data.position.wholesaleGoldGrams.toFixed(3)} g gold, ${data.position.wholesaleSilverGrams.toFixed(3)} g silver`,
          )}
          <p className="flex justify-between text-sm text-ink border-t border-hairline pt-2">
            <span>Cash in hand (by the books)</span>
            <span className="tabular-nums">{amount(data.position.cashInHandRupees)}</span>
          </p>
        </section>
      )}
    </div>
  );
}
