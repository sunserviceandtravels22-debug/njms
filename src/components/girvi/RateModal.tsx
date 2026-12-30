// Implements: FR-SET-01 | Screen: S-50 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §3
// Today's gold and silver rates, and the rate girvi is valued at.
'use client';

import React, { useState } from 'react';

const field = 'w-full min-h-[44px] px-3 rounded-xl border border-hairline bg-canvas text-base text-ink';

export function RateModal({
  rates,
  onClose,
}: {
  rates: { gold24PerGram: number; silver999PerGram: number; girviBenchmarkGoldPerGram: number; girviBenchmarkSilverPerGram: number };
  onClose: () => void;
}) {
  const start = (n: number, times = 1) => (n > 0 ? String(Math.round(n * times * 100) / 100) : '');
  const [form, setForm] = useState({
    gold10g: start(rates.gold24PerGram, 10),
    silverKg: start(rates.silver999PerGram, 1000),
    benchGold: start(rates.girviBenchmarkGoldPerGram),
    benchSilver: start(rates.girviBenchmarkSilverPerGram),
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!(Number(form.gold10g) > 0) || !(Number(form.silverKg) > 0)) return setError('Enter both rates');
    setSaving(true);
    setError('');
    try {
      const res = await fetch('/api/v1/rates/benchmark', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          benchmarkPurityPpt: 999,
          rateRupeesPer10g: Number(form.gold10g),
          silverRupeesPerKg: Number(form.silverKg),
          girviBenchmarkGoldPerGram: Number(form.benchGold) || undefined,
          girviBenchmarkSilverPerGram: Number(form.benchSilver) || undefined,
        }),
      });
      const json = await res.json();
      if (!json.ok) return setError(json.error || 'Could not save the rates');
      window.dispatchEvent(new CustomEvent('njms-rates-updated'));
      onClose();
    } catch {
      setError('No connection');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center sm:p-4" onClick={onClose}>
      <form onSubmit={save} className="bg-canvas w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-base font-medium text-ink">Today's rates</h2>
        <label className="block text-xs text-muted">24K gold, ₹ per 10 g<input className={field} type="number" inputMode="decimal" value={form.gold10g} onChange={set('gold10g')} /></label>
        <label className="block text-xs text-muted">999 silver, ₹ per kg<input className={field} type="number" inputMode="decimal" value={form.silverKg} onChange={set('silverKg')} /></label>
        <div className="grid grid-cols-2 gap-2">
          <label className="block text-xs text-muted">Girvi gold rate, ₹/g<input className={field} type="number" inputMode="decimal" value={form.benchGold} onChange={set('benchGold')} /></label>
          <label className="block text-xs text-muted">Girvi silver rate, ₹/g<input className={field} type="number" inputMode="decimal" value={form.benchSilver} onChange={set('benchSilver')} /></label>
        </div>
        {error && <p className="text-sm text-danger">{error}</p>}
        <div className="flex gap-2">
          <button type="button" className="flex-1 min-h-[44px] rounded-xl border border-hairline text-sm text-ink" onClick={onClose}>Cancel</button>
          <button type="submit" disabled={saving} className="flex-1 min-h-[44px] rounded-xl bg-ink text-white text-sm disabled:opacity-40">{saving ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </div>
  );
}
