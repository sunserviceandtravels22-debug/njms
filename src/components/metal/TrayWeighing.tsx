// Implements: FR-INV-14 | Screen: S-224 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §8
// Weigh each tray as it is; see what it should weigh and which pieces to look for.
import React, { useCallback, useEffect, useState } from 'react';

interface Piece { id: string; tagNo: string; name: string; grossMg: number; memo: boolean }
interface Count { id: string; scaleMg: number; expectedMg: number; status: string; reason: string | null; differenceMg: number; verdict: string }
interface Tray {
  id: string; name: string; metal: string; categories: string[]; purityPpt: number | null; tareMg: number; expectedMg: number;
  items: Piece[]; count: Count | null; suspects: string[];
}
interface Data {
  trays: Tray[]; loose: Piece[]; categories: string[]; canManage: boolean; canMarkMissing: boolean;
  history: { id: string; tray: string; date: string; differenceMg: number; status: string; reason: string | null }[];
}

const g = (mg: number) => `${(mg / 1000).toFixed(3)} g`;
const signed = (mg: number) => `${mg > 0 ? '+' : mg < 0 ? '−' : ''}${g(Math.abs(mg))}`;
const field = 'w-full min-h-[48px] px-3 rounded-xl border border-hairline bg-canvas text-base text-ink';
const button = 'min-h-[44px] px-4 rounded-xl border border-hairline text-sm text-ink disabled:opacity-50';
const emptyForm = { id: '', name: '', metal: 'GOLD', categories: [] as string[], tareGrams: '', purityPpt: '' };

export default function TrayWeighing() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [scale, setScale] = useState<Record<string, string>>({});
  const [form, setForm] = useState<typeof emptyForm | null>(null);
  const [reason, setReason] = useState<Record<string, string>>({});
  const [missing, setMissing] = useState<string | null>(null);
  const [seen, setSeen] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const json = await (await fetch('/api/v1/trays', { credentials: 'include' })).json();
      if (json.ok) setData(json.data);
      else setError(json.error || 'Could not load');
    } catch {
      setError('No connection');
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const send = async (url: string, body: object) => {
    setBusy(true);
    setMessage('');
    try {
      const res = await fetch(url, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!json.ok) setMessage(json.error);
      else {
        if (json.message) setMessage(json.message);
        await load();
      }
      return json;
    } catch {
      setMessage('No connection. Nothing was saved.');
      return { ok: false };
    } finally {
      setBusy(false);
    }
  };

  if (error) return <p role="alert" className="text-sm text-danger">{error}</p>;
  if (!data) return <p className="text-sm text-muted">Loading the trays…</p>;

  const done = data.trays.filter((t) => t.count).length;
  const editTray = (t: Tray) =>
    setForm({ id: t.id, name: t.name, metal: t.metal, categories: t.categories, tareGrams: String(t.tareMg / 1000), purityPpt: t.purityPpt ? String(t.purityPpt) : '' });

  return (
    <div className="space-y-3">
      {message && <p role="status" className="text-sm text-ink">{message}</p>}
      {data.trays.length > 0 && <p className="text-sm text-muted">{done} of {data.trays.length} trays weighed today.</p>}
      {data.trays.length === 0 && !form && (
        <p className="text-sm text-muted">
          No trays yet. Add one for each tray or box on the counter, say what is kept in it, and weigh it empty once.
        </p>
      )}

      {data.trays.map((t) => {
        const c = t.count;
        const bad = c && (c.verdict === 'SHORT' || c.verdict === 'EXTRA' || c.verdict === 'CHECK_UNIT');
        return (
          <section key={t.id} className="rounded-xl border border-hairline p-3 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-base font-medium text-ink break-words">{t.name}</h2>
                <p className="text-xs text-muted">{t.items.length} items · tray {g(t.tareMg)}</p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-xs text-muted">Should weigh</p>
                <p className="text-base font-medium text-ink tabular-nums">{g(t.expectedMg)}</p>
              </div>
            </div>

            <div className="flex gap-2">
              <input
                inputMode="decimal"
                value={scale[t.id] ?? ''}
                onChange={(e) => setScale({ ...scale, [t.id]: e.target.value })}
                placeholder="Scale shows (g)"
                aria-label={`Scale reading for ${t.name}, in grams`}
                className={field}
              />
              <button
                type="button"
                disabled={busy || !scale[t.id]}
                className="min-h-[48px] px-4 rounded-xl bg-primary text-on-primary text-sm font-medium disabled:opacity-50"
                onClick={async () => {
                  const json = await send('/api/v1/trays/count', { trayId: t.id, scaleGrams: scale[t.id] });
                  if (json.ok) setScale((s) => ({ ...s, [t.id]: '' }));
                }}
              >
                Save
              </button>
            </div>

            {c && (
              <p className={`text-sm ${bad ? 'text-danger' : 'text-success'}`}>
                Scale {g(c.scaleMg)}:{' '}
                {c.verdict === 'MATCHES'
                  ? 'matches.'
                  : c.verdict === 'CHECK_UNIT'
                    ? 'far from what is expected. Check the figure is in grams.'
                    : `${g(Math.abs(c.differenceMg))} ${c.verdict === 'SHORT' ? 'short' : 'extra'}.`}
                {c.status === 'APPROVED' && ` Accepted: ${c.reason}`}
              </p>
            )}

            {c && bad && c.status !== 'APPROVED' && c.verdict !== 'CHECK_UNIT' && (
              <div className="rounded-lg bg-surface-2 p-2 space-y-2">
                {t.suspects.length > 0 && (
                  <p className="text-xs text-ink">
                    Look first for: {t.items.filter((i) => t.suspects.includes(i.id)).map((i) => `${i.tagNo} (${g(i.grossMg)})`).join(', ')}
                  </p>
                )}
                {data.canManage && (
                  <div className="flex flex-wrap gap-2">
                    <input
                      value={reason[t.id] ?? ''}
                      onChange={(e) => setReason({ ...reason, [t.id]: e.target.value })}
                      placeholder="Reason for the difference"
                      aria-label="Reason for the difference"
                      className={`${field} flex-1 min-w-[180px]`}
                    />
                    <button type="button" className={button} disabled={busy || !reason[t.id]?.trim()} onClick={() => send('/api/v1/trays/count', { action: 'APPROVE', countId: c.id, reason: reason[t.id] })}>
                      Accept
                    </button>
                  </div>
                )}
              </div>
            )}

            <details>
              <summary className="min-h-[44px] flex items-center cursor-pointer text-sm text-ink">Pieces in this tray</summary>
              <ul className="divide-y divide-hairline">
                {t.items.map((i) => (
                  <li key={i.id} className="py-1">
                    <div className="flex items-center gap-2">
                      <label className="flex-1 min-w-0 flex items-center gap-2 min-h-[44px]">
                        <input type="checkbox" className="h-5 w-5 shrink-0" checked={Boolean(seen[i.id])} onChange={(e) => setSeen({ ...seen, [i.id]: e.target.checked })} />
                        <span className={`text-sm truncate ${t.suspects.includes(i.id) ? 'text-danger' : 'text-ink'}`}>
                          {i.tagNo} · {i.name} · {g(i.grossMg)}
                          {i.memo ? ' · memo, not ours' : ''}
                        </span>
                      </label>
                      {data.canMarkMissing && !seen[i.id] && (
                        <button type="button" className={`${button} text-danger`} onClick={() => setMissing(missing === i.id ? null : i.id)}>Missing</button>
                      )}
                    </div>
                    {missing === i.id && (
                      <div className="flex flex-wrap gap-2 pb-2">
                        <input value={reason[i.id] ?? ''} onChange={(e) => setReason({ ...reason, [i.id]: e.target.value })} placeholder="What happened?" aria-label="What happened" className={`${field} flex-1 min-w-[180px]`} />
                        <button
                          type="button"
                          className={button}
                          disabled={busy || !reason[i.id]?.trim()}
                          onClick={async () => {
                            const json = await send('/api/v1/trays/count', { action: 'MISSING', itemId: i.id, reason: reason[i.id] });
                            if (json.ok) setMissing(null);
                          }}
                        >
                          Remove from stock
                        </button>
                      </div>
                    )}
                  </li>
                ))}
                {t.items.length === 0 && <li className="py-2 text-xs text-muted">Nothing in stock belongs here.</li>}
              </ul>
              {data.canManage && (
                <div className="flex gap-2 pt-2">
                  <button type="button" className={button} onClick={() => editTray(t)}>Change tray</button>
                  <button type="button" className={`${button} text-danger`} onClick={() => send('/api/v1/trays', { remove: t.id })}>Remove tray</button>
                </div>
              )}
            </details>
          </section>
        );
      })}

      {data.loose.length > 0 && data.trays.length > 0 && (
        <details className="rounded-xl border border-hairline p-3">
          <summary className="min-h-[44px] flex items-center cursor-pointer text-sm text-ink">{data.loose.length} items are in no tray</summary>
          <p className="text-xs text-muted">{data.loose.slice(0, 40).map((i) => `${i.tagNo} ${i.name}`).join(' · ')}{data.loose.length > 40 ? ' …' : ''}</p>
        </details>
      )}

      {data.canManage &&
        (form ? (
          <form
            className="rounded-xl border border-hairline p-3 space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              const json = await send('/api/v1/trays', form);
              if (json.ok) setForm(null);
            }}
          >
            <h2 className="text-base font-medium text-ink">{form.id ? 'Change tray' : 'New tray'}</h2>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Tray name, e.g. Rings 22K" aria-label="Tray name" className={field} />
            <div className="grid grid-cols-2 gap-2">
              <select value={form.metal} onChange={(e) => setForm({ ...form, metal: e.target.value })} aria-label="Metal" className={field}>
                <option value="GOLD">Gold</option>
                <option value="SILVER">Silver</option>
              </select>
              <input inputMode="decimal" value={form.tareGrams} onChange={(e) => setForm({ ...form, tareGrams: e.target.value })} placeholder="Empty tray (g)" aria-label="Empty tray weight in grams" className={field} />
            </div>
            <input inputMode="numeric" value={form.purityPpt} onChange={(e) => setForm({ ...form, purityPpt: e.target.value })} placeholder="Only one purity? e.g. 916 (optional)" aria-label="Purity kept in this tray" className={field} />
            <fieldset>
              <legend className="text-xs text-muted mb-1">What is kept in it?</legend>
              <div className="flex flex-wrap gap-2">
                {data.categories.map((c) => {
                  const on = form.categories.includes(c);
                  return (
                    <button
                      key={c}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setForm({ ...form, categories: on ? form.categories.filter((x) => x !== c) : [...form.categories, c] })}
                      className={`min-h-[44px] px-3 rounded-full border text-sm ${on ? 'bg-ink text-canvas border-ink' : 'border-hairline text-ink'}`}
                    >
                      {c}
                    </button>
                  );
                })}
                {data.categories.length === 0 && <p className="text-xs text-muted">Add stock first; its categories appear here.</p>}
              </div>
            </fieldset>
            <div className="flex gap-2">
              <button type="submit" disabled={busy} className="min-h-[48px] flex-1 rounded-2xl bg-primary text-on-primary text-sm font-medium disabled:opacity-50">Save tray</button>
              <button type="button" className={button} onClick={() => setForm(null)}>Cancel</button>
            </div>
          </form>
        ) : (
          <button type="button" className={button} onClick={() => setForm(emptyForm)}>+ Add a tray</button>
        ))}

      {data.history.length > 0 && (
        <details className="rounded-xl border border-hairline p-3">
          <summary className="min-h-[44px] flex items-center cursor-pointer text-sm text-ink">Past weighings</summary>
          <ul className="divide-y divide-hairline">
            {data.history.map((h) => (
              <li key={h.id} className="py-2 flex justify-between gap-2 text-sm">
                <span className="min-w-0 truncate text-ink">{h.date} · {h.tray}{h.reason ? ` · ${h.reason}` : ''}</span>
                <span className="shrink-0 tabular-nums text-muted">{signed(h.differenceMg)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
