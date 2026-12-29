'use client';
// Implements: FR-SET-01 | Screen: S-90 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §3
// Settings: sections, each saved on its own, built from the one list of settings.
import React, { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { readField, sectionById, SECTIONS, type Field, type Section } from '@/domain/settings/registry';

type Values = Record<string, string | boolean>;
interface Health {
  booksBalance: boolean;
  lastBackup: string | null;
  stockWithoutCost: number;
  stockNotInBooks: number;
  changes: { id: string; at: string; by: string; setting: string }[];
}

const box = 'w-full min-h-[48px] px-3 rounded-xl border border-hairline bg-canvas text-base text-ink';

const shown = (settings: Record<string, unknown>, section: Section): Values =>
  Object.fromEntries(
    section.fields.map((f) => {
      const v = readField(settings, f);
      return [f.id, typeof v === 'boolean' ? v : Array.isArray(v) ? v.join(', ') : String(v)];
    }),
  );

function FieldInput({ field, value, error, onChange }: { field: Field; value: string | boolean; error?: string; onChange: (v: string | boolean) => void }) {
  const id = `set-${field.id}`;
  if (field.type === 'bool') {
    return (
      <label className="flex items-center gap-3 min-h-[48px] text-sm text-ink">
        <input type="checkbox" className="h-5 w-5 shrink-0" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} />
        <span>{field.label}</span>
      </label>
    );
  }
  const common = { id, value: String(value), 'aria-invalid': Boolean(error), className: box };
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-xs text-muted">{field.label}{field.required ? ' *' : ''}</label>
      {field.type === 'textarea' ? (
        <textarea {...common} rows={3} className={`${box} py-2`} onChange={(e) => onChange(e.target.value)} />
      ) : field.type === 'select' ? (
        <select {...common} onChange={(e) => onChange(e.target.value)}>
          {field.options!.map(([v, label]) => (
            <option key={v} value={v}>{label}</option>
          ))}
        </select>
      ) : (
        <input {...common} inputMode={field.type === 'number' ? 'decimal' : 'text'} onChange={(e) => onChange(e.target.value)} />
      )}
      {error ? <p role="alert" className="text-xs text-danger">{error}</p> : field.help && <p className="text-xs text-muted">{field.help}</p>}
    </div>
  );
}

function Settings() {
  const router = useRouter();
  const open = sectionById(useSearchParams().get('section') ?? '');
  const [settings, setSettings] = useState<Record<string, unknown> | null>(null);
  const [health, setHealth] = useState<Health | null>(null);
  const [values, setValues] = useState<Values>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [find, setFind] = useState('');

  const load = useCallback(async () => {
    try {
      const json = await (await fetch('/api/v1/settings', { credentials: 'include' })).json();
      if (!json.settings) return setLoadError('Could not load settings');
      setSettings(json.settings);
      setLoadError('');
      const h = await (await fetch('/api/v1/settings/health', { credentials: 'include' })).json();
      if (h.ok) setHealth(h.data);
    } catch {
      setLoadError('No connection. Settings could not be loaded.');
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    setErrors({});
    setMessage('');
    if (open && settings) setValues(shown(settings, open));
    // Only when the section or the saved values change, not while typing
  }, [open, settings]);

  const dirty = Boolean(open && settings && JSON.stringify(values) !== JSON.stringify(shown(settings, open)) && Object.keys(values).length);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!open) return;
    setSaving(true);
    setMessage('');
    setErrors({});
    try {
      const res = await fetch('/api/v1/settings', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ section: open.id, values }),
      });
      const json = await res.json();
      if (!json.ok) {
        setErrors(json.fields ?? {});
        setMessage(json.error || 'Nothing was saved');
      } else {
        await load();
        setMessage(json.message);
        window.dispatchEvent(new CustomEvent('njms-settings-saved'));
      }
    } catch {
      setMessage('No connection. Nothing was saved.');
    } finally {
      setSaving(false);
    }
  };

  const back = () => {
    if (dirty && !window.confirm('Leave without saving your changes?')) return;
    router.push('/settings');
  };

  if (loadError) return <p role="alert" className="p-4 text-sm text-danger">{loadError}</p>;
  if (!settings) return <p className="p-4 text-sm text-muted">Loading settings…</p>;

  if (open) {
    return (
      <div className="max-w-xl mx-auto space-y-4 pb-24">
        <button type="button" onClick={back} className="min-h-[44px] inline-flex items-center gap-1 text-sm text-ink">
          <ChevronLeft className="w-4 h-4" /> All settings
        </button>
        <div>
          <h1 className="text-2xl font-medium text-ink">{open.title}</h1>
          <p className="text-sm text-muted">{open.blurb}</p>
        </div>
        {open.fields.length > 0 && (
          <form onSubmit={save} className="space-y-4">
            {open.fields.map((f) => (
              <FieldInput key={f.id} field={f} value={values[f.id] ?? ''} error={errors[f.id]} onChange={(v) => { setValues((old) => ({ ...old, [f.id]: v })); setMessage(''); }} />
            ))}
            {message && <p role="status" className={`text-sm ${Object.keys(errors).length ? 'text-danger' : 'text-ink'}`}>{message}</p>}
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={saving || !dirty} className="min-h-[48px] flex-1 rounded-2xl bg-primary text-on-primary font-medium disabled:opacity-50">
                {saving ? 'Saving…' : dirty ? 'Save' : 'Saved'}
              </button>
              <button
                type="button"
                className="min-h-[48px] px-4 rounded-2xl border border-hairline text-sm text-ink"
                onClick={() => setValues(Object.fromEntries(open.fields.map((f) => [f.id, typeof f.fallback === 'boolean' ? f.fallback : Array.isArray(f.fallback) ? f.fallback.join(', ') : String(f.fallback)])))}
              >
                Starting values
              </button>
            </div>
          </form>
        )}
        {open.links && (
          <ul className="divide-y divide-hairline border-y border-hairline">
            {open.links.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="flex items-center justify-between min-h-[52px] text-ink">
                  {l.label}
                  <ChevronRight className="w-4 h-4 text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  const needle = find.trim().toLowerCase();
  const matches = SECTIONS.filter((s) => !needle || [s.title, s.blurb, ...s.fields.map((f) => f.label)].join(' ').toLowerCase().includes(needle));
  const shopValue = (id: string) => String(readField(settings, sectionById('shop')!.fields.find((f) => f.id === id)!));
  const missing = [!shopValue('address') && 'address', !shopValue('phone') && 'phone'].filter(Boolean) as string[];
  const note = (s: Section) => {
    if (s.id === 'shop') return missing.length ? `Still to fill: ${missing.join(', ')}` : shopValue('name');
    if (s.id === 'tax') return readField(settings, s.fields[0]) ? `GST ${readField(settings, s.fields[1])}%` : 'GST off';
    if (s.id === 'data') return health?.lastBackup ? `Last backup ${new Date(health.lastBackup).toLocaleDateString('en-IN')}` : 'No backup taken yet';
    return s.blurb;
  };

  return (
    <div className="max-w-xl mx-auto space-y-4 pb-24">
      <h1 className="text-2xl font-medium text-ink">Settings</h1>
      <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a setting" aria-label="Find a setting" className={box} />
      <ul className="divide-y divide-hairline border-y border-hairline">
        {matches.map((s) => (
          <li key={s.id}>
            <Link href={`/settings?section=${s.id}`} className="flex items-center justify-between gap-3 min-h-[60px] py-2">
              <span className="min-w-0">
                <span className="block text-base text-ink">{s.title}</span>
                <span className={`block text-xs truncate ${s.id === 'shop' && missing.length ? 'text-danger' : 'text-muted'}`}>{note(s)}</span>
              </span>
              <ChevronRight className="w-4 h-4 text-muted shrink-0" />
            </Link>
          </li>
        ))}
        {matches.length === 0 && <li className="py-4 text-sm text-muted">No setting matches “{find}”.</li>}
      </ul>

      {health && (
        <section className="rounded-xl border border-hairline p-3 space-y-1 text-sm">
          <h2 className="text-base font-medium text-ink">Health</h2>
          <p className={health.booksBalance ? 'text-success' : 'text-danger'}>{health.booksBalance ? 'The accounts balance.' : 'The accounts do not balance. Check Ledgers.'}</p>
          <p className={health.stockWithoutCost ? 'text-danger' : 'text-ink'}>
            {health.stockWithoutCost ? `${health.stockWithoutCost} items in stock have no cost, so their profit will not be known.` : 'Every item in stock has a cost.'}
          </p>
          {health.stockNotInBooks > 0 && (
            <div className="rounded-lg bg-surface-2 p-2 space-y-2">
              <p className="text-ink">{health.stockNotInBooks} items in stock have a cost that is not yet in the stock account.</p>
              <button
                type="button"
                className="min-h-[44px] px-4 rounded-xl border border-hairline text-sm text-ink"
                onClick={async () => {
                  const json = await (await fetch('/api/v1/settings/health', { method: 'POST', credentials: 'include' })).json();
                  setMessage(json.ok ? json.message : json.error);
                  load();
                }}
              >
                Enter them in the accounts
              </button>
              {message && <p role="status" className="text-ink">{message}</p>}
            </div>
          )}
          {health.changes.length > 0 && (
            <details>
              <summary className="min-h-[44px] flex items-center cursor-pointer text-ink">Recent changes to settings</summary>
              <ul className="text-xs text-muted space-y-1">
                {health.changes.map((c) => (
                  <li key={c.id}>{new Date(c.at).toLocaleString('en-IN')} · {c.by} changed {c.setting}</li>
                ))}
              </ul>
            </details>
          )}
        </section>
      )}
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<p className="p-4 text-sm text-muted">Loading settings…</p>}>
      <Settings />
    </Suspense>
  );
}
