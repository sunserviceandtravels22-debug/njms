'use client';
// Implements: FR-HOM-04 | Screen: S-04 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §2
// Open the day, close it in steps, and see past days.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { PrintSlip, type Slip } from '@/components/common/PrintSlip';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { DraftBanner } from '@/components/ui/DraftBanner';
import { useDraft } from '@/lib/useDraft';
import { BLANK_COUNT, countedPaise, DENOMINATIONS, type DrawerCount } from '@/domain/day/count';
import { todayInIndia } from '@/domain/dates';

interface Data {
  date: string; role: string; state: 'NOT_OPENED' | 'OPEN' | 'CLOSED'; opened: boolean; expectedPaise: string;
  rules: { lockOnClose: boolean; limitPaise: string };
  previous: { date: string; countedPaise: string | null; afterCount: number; afterPaise: string } | null;
  closed: { expectedPaise: string; countedPaise: string | null; differencePaise: string; by: string; afterCount: number; afterPaise: string } | null;
  unclosed: string[];
  money: { cashIn: string; cashOut: string; upiCardIn: string; bankIn: string; bankOut: string; chequesWaiting: number };
  checks: { openAlerts: number; stillOut: string[]; handovers: number; recalls: number; trays: number; traysWeighed: number };
  history: { date: string; state: string; countedPaise: string | null; differencePaise: string | null; reason: string | null; closedBy: string; reopened: number }[];
}

const money = (p: string | number | bigint | null) => (p === null ? '—' : `${Number(p) < 0 ? '−' : ''}₹${Math.abs(Number(p) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`);
const dayName = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const field = 'w-full min-h-[48px] px-3 rounded-xl border border-hairline bg-canvas text-base text-ink';
const button = 'min-h-[44px] px-4 rounded-xl border border-hairline text-sm text-ink disabled:opacity-50';
const primary = 'w-full min-h-[52px] rounded-2xl bg-primary text-on-primary font-medium disabled:opacity-50';

function Line({ label, value, tone }: { label: string; value: string; tone?: 'bad' | 'good' }) {
  return (
    <div className="flex justify-between gap-3 py-2 text-sm">
      <span className="text-ink min-w-0">{label}</span>
      <span className={`tabular-nums shrink-0 ${tone === 'bad' ? 'text-danger' : tone === 'good' ? 'text-success' : 'text-ink'}`}>{value}</span>
    </div>
  );
}

function Counter({ count, onChange }: { count: DrawerCount; onChange: (c: DrawerCount) => void }) {
  return (
    <div className="space-y-2">
      {DENOMINATIONS.map((d) => (
        <label key={d} className="flex items-center justify-between gap-3">
          <span className="text-sm text-ink w-24">₹{d} notes</span>
          <input
            inputMode="numeric"
            aria-label={`Number of ₹${d} notes`}
            disabled={count.empty}
            value={count.notes[d] ?? ''}
            onChange={(e) => onChange({ ...count, notes: { ...count.notes, [d]: e.target.value.replace(/\D/g, '') } })}
            className="w-28 min-h-[44px] px-3 rounded-xl border border-hairline bg-canvas text-base text-right tabular-nums disabled:opacity-40"
          />
          <span className="flex-1 text-right text-sm text-muted tabular-nums">{count.notes[d] ? money(Number(count.notes[d]) * d * 100) : ''}</span>
        </label>
      ))}
      <label className="block text-xs text-muted space-y-1">
        <span>Coins and smaller notes</span>
        <MoneyInput value={count.coins} onValue={(coins) => onChange({ ...count, coins })} words={false} disabled={count.empty} aria-label="Coins and smaller notes in rupees" />
      </label>
      <label className="flex items-center gap-3 min-h-[44px] text-sm text-ink">
        <input type="checkbox" className="h-5 w-5" checked={count.empty} onChange={(e) => onChange({ ...BLANK_COUNT, empty: e.target.checked })} />
        The drawer is empty
      </label>
    </div>
  );
}

export default function DayPage() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [step, setStep] = useState(0);
  const [count, setCount] = useState<DrawerCount>(BLANK_COUNT);
  const [reason, setReason] = useState('');
  const [pin, setPin] = useState('');
  const [checks, setChecks] = useState({ stock: false, packets: false });
  const [busy, setBusy] = useState(false);
  const [skip, setSkip] = useState<{ date: string; reason: string } | null>(null);
  const [reopen, setReopen] = useState<{ date: string; reason: string } | null>(null);
  const [slip, setSlip] = useState<Slip | null>(null);

  const load = useCallback(async () => {
    try {
      const json = await (await fetch('/api/v1/day', { credentials: 'include' })).json();
      if (json.ok) {
        setData(json.data);
        setError('');
      } else setError(json.error);
    } catch {
      setError('No connection');
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const draftData = useMemo(() => ({ count, day: todayInIndia() }), [count]);
  const draft = useDraft('day-count', 'drawer', draftData);
  const counted = countedPaise(count);

  const send = async (body: object) => {
    setBusy(true);
    setMessage('');
    try {
      const res = await fetch('/api/v1/day', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      setMessage(json.ok ? json.message : json.error);
      if (json.ok) {
        setCount(BLANK_COUNT);
        setReason('');
        setPin('');
        setStep(0);
        setSkip(null);
        setReopen(null);
        await draft.discardDraft();
        await load();
      }
    } catch {
      setMessage('No connection. Nothing was saved; your count is kept.');
    } finally {
      setBusy(false);
    }
  };

  if (error) return <p role="alert" className="p-4 text-sm text-danger">{error}</p>;
  if (!data) return <p className="p-4 text-sm text-muted">Loading today…</p>;

  const expected = BigInt(data.expectedPaise);
  const difference = counted === null ? null : counted - expected;
  const boss = data.role === 'OWNER' || data.role === 'MANAGER';
  const notOpened = data.state === 'NOT_OPENED';
  const banner = draft.hasDraft && draft.draftData?.day === data.date && countedPaise(draft.draftData.count) !== null && counted === null;

  const openWith = (amount: bigint) => send({ action: 'OPEN', countedPaise: amount.toString(), reason, counts: count });
  const close = () =>
    send({ action: 'CLOSE', date: data.date, countedPaise: counted === null ? null : counted.toString(), reason, pin, checks, counts: count });

  return (
    <div className="max-w-xl mx-auto space-y-4 pb-24">
      <div>
        <h1 className="text-2xl font-medium text-ink">Day</h1>
        <p className="text-sm text-muted">
          {dayName(data.date)} · {data.state === 'CLOSED' ? 'closed' : data.opened ? 'open' : 'not opened'}
        </p>
      </div>
      {message && <p role="status" className="rounded-xl bg-surface-2 p-3 text-sm text-ink">{message}</p>}

      {data.unclosed.length > 0 && (
        <section role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2 text-sm text-amber-900">
          <p>Not closed: {data.unclosed.map(dayName).join(', ')}</p>
          {boss ? (
            skip ? (
              <div className="space-y-2">
                <input value={skip.reason} onChange={(e) => setSkip({ ...skip, reason: e.target.value })} placeholder="Why was it not closed?" aria-label="Why the day was not closed" className={field} />
                <div className="flex gap-2">
                  <button type="button" className={button} disabled={busy || !skip.reason.trim()} onClick={() => send({ action: 'CLOSE', date: skip.date, skipCount: true, reason: skip.reason })}>
                    Close {dayName(skip.date)}
                  </button>
                  <button type="button" className={button} onClick={() => setSkip(null)}>Cancel</button>
                </div>
              </div>
            ) : (
              <button type="button" className={button} onClick={() => setSkip({ date: data.unclosed[0], reason: '' })}>
                Close {dayName(data.unclosed[0])} without a count
              </button>
            )
          ) : (
            <p>Ask a manager to close it.</p>
          )}
        </section>
      )}

      {banner && <DraftBanner timestamp={draft.draftTimestamp} onResume={() => setCount(draft.draftData!.count)} onDiscard={draft.discardDraft} />}

      {notOpened && (
        <section className="rounded-xl border border-hairline p-3 space-y-3">
          <h2 className="text-base font-medium text-ink">Open the day</h2>
          <Line label="Cash the books expect in the drawer" value={money(expected)} />
          {data.previous && data.previous.afterCount > 0 && (
            <p className="text-xs text-muted">
              Includes {money(data.previous.afterPaise)} from {data.previous.afterCount} cash entr{data.previous.afterCount === 1 ? 'y' : 'ies'} made after {dayName(data.previous.date)} was counted.
            </p>
          )}
          <button type="button" className={primary} disabled={busy || expected < 0n} onClick={() => openWith(expected)}>
            It matches, open the day
          </button>
          <details>
            <summary className="min-h-[44px] flex items-center cursor-pointer text-sm text-ink">Count it instead</summary>
            <Counter count={count} onChange={setCount} />
            <Line label="You counted" value={money(counted)} />
            {difference !== null && difference !== 0n && (
              <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why does it differ?" aria-label="Reason for the difference" className={field} />
            )}
            <button type="button" className={`${button} mt-2 w-full`} disabled={busy || counted === null} onClick={() => openWith(counted!)}>
              Open with this count
            </button>
          </details>
        </section>
      )}

      {data.state !== 'CLOSED' && (
        <section className="rounded-xl border border-hairline p-3 space-y-3">
          <h2 className="text-base font-medium text-ink">Close the day</h2>
          <ol className="flex gap-1" aria-label={`Step ${step + 1} of 4`}>
            {[0, 1, 2, 3].map((i) => (
              <li key={i} className={`h-1.5 flex-1 rounded ${i <= step ? 'bg-ink' : 'bg-surface-2'}`} />
            ))}
          </ol>

          {step === 0 && (
            <>
              <h3 className="text-sm font-medium text-ink">1. Count the cash</h3>
              <Counter count={count} onChange={setCount} />
              <Line label="Books expect" value={money(expected)} />
              <Line label="You counted" value={counted === null ? 'not counted' : money(counted)} />
              <Line label="Difference" value={difference === null ? '—' : difference === 0n ? 'none' : `${money(difference)} ${difference > 0n ? 'over' : 'short'}`} tone={difference === null ? undefined : difference === 0n ? 'good' : 'bad'} />
              {expected < 0n && <p className="text-sm text-danger">The books show less than nothing in the drawer. Check the cash book for a missing entry.</p>}
              <div className="flex flex-wrap gap-2">
                <Link href="/cashbook" className={`${button} inline-flex items-center`}>Cash taken out, added or banked</Link>
              </div>
              <button type="button" className={primary} disabled={counted === null} onClick={() => setStep(1)}>Next</button>
            </>
          )}

          {step === 1 && (
            <>
              <h3 className="text-sm font-medium text-ink">2. Check the other money</h3>
              <Line label="UPI and card received today" value={money(data.money.upiCardIn)} />
              <Line label="Received into the bank today" value={money(data.money.bankIn)} />
              <Line label="Paid from the bank today" value={money(data.money.bankOut)} />
              <Line label="Cheques waiting" value={String(data.money.chequesWaiting)} />
              <p className="text-xs text-muted">Compare with your phone or bank statement. Settle arrivals in the cash book.</p>
              <div className="flex gap-2">
                <button type="button" className={button} onClick={() => setStep(0)}>Back</button>
                <button type="button" className={`${button} flex-1`} onClick={() => setStep(2)}>Next</button>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <h3 className="text-sm font-medium text-ink">3. Stock and girvi packets</h3>
              {data.checks.trays > 0 ? (
                <Line label="Trays weighed today" value={`${data.checks.traysWeighed} of ${data.checks.trays}`} tone={data.checks.traysWeighed < data.checks.trays ? 'bad' : 'good'} />
              ) : (
                <p className="text-xs text-muted">No trays set up yet.</p>
              )}
              <Link href="/inventory/metal-command" className={`${button} inline-flex items-center`}>Weigh trays</Link>
              {data.checks.stillOut.length > 0 && (
                <p className="text-sm text-danger">Not put back: {data.checks.stillOut.join(', ')}</p>
              )}
              <Link href="/places" className={`${button} inline-flex items-center`}>Places and dabbas</Link>
              <Line label="Girvi waiting to be handed back" value={String(data.checks.handovers)} />
              <Line label="Packets being recalled from vendors" value={String(data.checks.recalls)} />
              <Line label="Matters needing you now or today" value={String(data.checks.openAlerts)} tone={data.checks.openAlerts > 0 ? 'bad' : 'good'} />
              {data.checks.openAlerts > 0 && (
                <Link href="/alerts" className={`${button} inline-flex items-center`}>See what needs you</Link>
              )}
              {(['stock', 'packets'] as const).map((key) => (
                <label key={key} className="flex items-center gap-3 min-h-[48px] text-sm text-ink">
                  <input type="checkbox" className="h-5 w-5" checked={checks[key]} onChange={(e) => setChecks({ ...checks, [key]: e.target.checked })} />
                  {key === 'stock' ? 'Stock on the counter and in the safe is checked' : 'Girvi packets and handovers are checked'}
                </label>
              ))}
              <div className="flex gap-2">
                <button type="button" className={button} onClick={() => setStep(1)}>Back</button>
                <button type="button" className={`${button} flex-1`} disabled={!checks.stock || !checks.packets} onClick={() => setStep(3)}>Next</button>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <h3 className="text-sm font-medium text-ink">4. Review and close</h3>
              <Line label="Cash in today" value={money(data.money.cashIn)} />
              <Line label="Cash out today" value={money(data.money.cashOut)} />
              <Line label="Books expect" value={money(expected)} />
              <Line label="Counted" value={money(counted)} />
              <Line label="Difference" value={difference === 0n || difference === null ? 'none' : `${money(difference)} ${difference > 0n ? 'over' : 'short'}`} tone={difference ? 'bad' : 'good'} />
              {difference !== null && difference !== 0n && (
                <>
                  <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why does it differ?" aria-label="Reason for the difference" className={field} />
                  <input type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} placeholder="Manager or owner PIN" aria-label="Manager or owner PIN" autoComplete="off" className={field} />
                </>
              )}
              <p className="text-xs text-muted">
                {data.rules.lockOnClose ? 'After closing, no more bills or money can be entered today.' : 'A bill made after closing is still recorded, and is counted in the next opening cash.'}
              </p>
              <div className="flex gap-2">
                <button type="button" className={button} onClick={() => setStep(2)}>Back</button>
                <button type="button" className={`${primary} flex-1`} disabled={busy} onClick={close}>{busy ? 'Closing…' : 'Close the day'}</button>
              </div>
            </>
          )}
        </section>
      )}

      {data.closed && (
        <section className="rounded-xl border border-hairline p-3">
          <h2 className="text-base font-medium text-ink">Today is closed</h2>
          <Line label="Books expected" value={money(data.closed.expectedPaise)} />
          <Line label="Counted" value={money(data.closed.countedPaise)} />
          <Line label="Difference" value={money(data.closed.differencePaise)} tone={Number(data.closed.differencePaise) ? 'bad' : 'good'} />
          <Line label="Closed by" value={data.closed.by} />
          {data.closed.afterCount > 0 && <Line label={`${data.closed.afterCount} cash entries after closing`} value={money(data.closed.afterPaise)} tone="bad" />}
          <div className="flex flex-wrap gap-2 pt-2">
            <button
              type="button"
              className={button}
              onClick={() =>
                setSlip({
                  title: 'Day summary',
                  number: data.date,
                  rows: [
                    ['Cash in', money(data.money.cashIn)], ['Cash out', money(data.money.cashOut)], ['UPI and card', money(data.money.upiCardIn)],
                    ['Bank in', money(data.money.bankIn)], ['Counted', money(data.closed!.countedPaise)], ['Difference', money(data.closed!.differencePaise)], ['Closed by', data.closed!.by],
                  ],
                })
              }
            >
              Print summary
            </button>
            {data.role === 'OWNER' && <button type="button" className={button} onClick={() => setReopen({ date: data.date, reason: '' })}>Reopen</button>}
          </div>
        </section>
      )}

      {reopen && (
        <section className="rounded-xl border border-hairline p-3 space-y-2">
          <p className="text-sm text-ink">Reopen {dayName(reopen.date)}</p>
          <input value={reopen.reason} onChange={(e) => setReopen({ ...reopen, reason: e.target.value })} placeholder="Why reopen it?" aria-label="Reason for reopening" className={field} />
          <div className="flex gap-2">
            <button type="button" className={button} disabled={busy || !reopen.reason.trim()} onClick={() => send({ action: 'REOPEN', date: reopen.date, reason: reopen.reason })}>Reopen</button>
            <button type="button" className={button} onClick={() => setReopen(null)}>Cancel</button>
          </div>
        </section>
      )}

      {data.history.length > 0 && (
        <section>
          <h2 className="text-base font-medium text-ink">Past days</h2>
          <ul className="divide-y divide-hairline border-y border-hairline">
            {data.history.map((h) => (
              <li key={h.date} className="py-2 flex items-center justify-between gap-3">
                <span className="min-w-0">
                  <span className="block text-sm text-ink">{dayName(h.date)} · {h.state === 'CLOSED' ? 'closed' : 'open'}{h.reopened ? ' · reopened' : ''}</span>
                  <span className="block text-xs text-muted truncate">{[h.closedBy, h.reason].filter(Boolean).join(' · ')}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block text-sm tabular-nums text-ink">{h.countedPaise === null ? 'no count' : money(h.countedPaise)}</span>
                  {Number(h.differencePaise) !== 0 && h.differencePaise !== null && <span className="block text-xs tabular-nums text-danger">{money(h.differencePaise)}</span>}
                </span>
                {data.role === 'OWNER' && h.state === 'CLOSED' && h.date !== data.date && (
                  <button type="button" className={button} onClick={() => setReopen({ date: h.date, reason: '' })}>Reopen</button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {slip && <PrintSlip slip={slip} onClose={() => setSlip(null)} />}
    </div>
  );
}
