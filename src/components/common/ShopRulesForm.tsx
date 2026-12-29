'use client';
// Implements: FR-SET-01 | Screen: S-90 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §12
import { useBranding } from '@/lib/useBranding';
import { type Branding } from '@/domain/settings/branding';
import React, { useEffect, useState } from 'react';
import { DEFAULT_IDLE_MINUTES } from '@/domain/security/loginRules';
import { useShopRules } from '@/lib/useShopRules';
import type { ShopRules } from '@/domain/settings/shopRules';
import { useShopInfo } from '@/lib/useShopInfo';

const input = 'w-full min-h-[44px] px-3 py-2 bg-canvas border border-hairline rounded-md text-base text-ink';

export default function ShopRulesForm() {
  const [form, setForm] = useState<Record<string, string> | null>(null);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const shop = useShopInfo();
  const [bisRegNo, setBisRegNo] = useState<string | null>(null);
  const [terms, setTerms] = useState<string | null>(null);
  const [idle, setIdle] = useState<string | null>(null);
  useEffect(() => {
    fetch('/api/v1/settings', { credentials: 'include' })
      .then((r) => r.json())
      .then((json) => setIdle(String(json.settings?.['security.idleMinutes'] ?? DEFAULT_IDLE_MINUTES)))
      .catch(() => {});
  }, []);

  useShopRules((r: ShopRules) =>
    setForm({
      girviInterestMode: r.girviInterestMode,
      vendorRatePct: String(r.vendorRatePct),
      vendorSharePct: String(r.vendorSharePct),
      udhariDueDays: String(r.udhariDueDays),
      udhariRatePct: String(r.udhariRatePct),
      udhariRoundOffRupees: String(r.udhariRoundOffRupees),
      trayGoldToleranceGrams: String(r.trayGoldToleranceGrams),
      traySilverToleranceGrams: String(r.traySilverToleranceGrams),
      saleMakingGoldPerGram: String(r.saleMakingGoldPerGram),
      saleMakingSilverPerGram: String(r.saleMakingSilverPerGram),
      saleWastagePct: String(r.saleWastagePct),
      saleHallmarkRupees: String(r.saleHallmarkRupees),
      lotCategories: r.lotCategories.join(', '),
    }),
  );
  const savedBranding = useBranding();
  const [chosenBranding, setChosenBranding] = useState<Branding | null>(null);
  if (!form) return null;

  const branding = chosenBranding ?? savedBranding;

  const set = (key: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f!, [key]: e.target.value }));

  const save = async () => {
    setSaving(true);
    setMessage('');
    try {
      const res = await fetch('/api/v1/settings', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          updates: {
          'shop.bisRegNo': (bisRegNo ?? shop.bisRegNo).trim(),
          'shop.terms': (terms ?? shop.terms).trim(),
          ...(chosenBranding ? { 'documents.branding': chosenBranding } : {}),
          ...(idle !== null ? { 'security.idleMinutes': Number(idle) } : {}),
          'shop.rules': {
            girviInterestMode: form.girviInterestMode,
            vendorRatePct: Number(form.vendorRatePct),
            vendorSharePct: Number(form.vendorSharePct),
            udhariDueDays: Number(form.udhariDueDays),
            udhariRatePct: Number(form.udhariRatePct),
            udhariRoundOffRupees: Number(form.udhariRoundOffRupees),
            trayGoldToleranceGrams: Number(form.trayGoldToleranceGrams),
            traySilverToleranceGrams: Number(form.traySilverToleranceGrams),
            saleMakingGoldPerGram: Number(form.saleMakingGoldPerGram),
            saleMakingSilverPerGram: Number(form.saleMakingSilverPerGram),
            saleWastagePct: Number(form.saleWastagePct),
            saleHallmarkRupees: Number(form.saleHallmarkRupees),
            lotCategories: form.lotCategories.split(',').map((c) => c.trim()).filter(Boolean),
          },
          },
        }),
      });
      const json = await res.json();
      setMessage(json.ok ? 'Saved.' : json.error || 'Could not save.');
    } catch {
      setMessage('No connection. Nothing was saved.');
    } finally {
      setSaving(false);
    }
  };

  const number = (label: string, key: string) => (
    <label className="block text-xs text-muted space-y-1">
      <span>{label}</span>
      <input type="number" inputMode="decimal" min="0" step="0.05" value={form[key]} onChange={set(key)} className={input} />
    </label>
  );

  return (
    <section className="bg-canvas border border-hairline rounded-xl p-4 space-y-3">
      <h2 className="text-sm font-medium text-ink">Your shop rules</h2>
      <p className="text-xs text-muted">Starting values on new entries. You can still change each one at the counter.</p>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <label className="block text-xs text-muted space-y-1">
          <span>Girvi interest method</span>
          <select value={form.girviInterestMode} onChange={set('girviInterestMode')} className={input}>
            <option value="COMPOUND_YEARLY">Yearly compound</option>
            <option value="COMPOUND_HALF_YEARLY">6-month compound</option>
            <option value="COMPOUND_MONTHLY">Monthly compound</option>
            <option value="SIMPLE">Simple</option>
          </select>
        </label>
        {number('Vendor interest % per month', 'vendorRatePct')}
        {number('Suggested vendor amount (% of customer loan)', 'vendorSharePct')}
        {number('Udhari due after (days)', 'udhariDueDays')}
        {number('Udhari interest % per month if late', 'udhariRatePct')}
        {number('Udhari interest ₹ that staff may waive', 'udhariRoundOffRupees')}
        {number('Gold tray may differ by (grams)', 'trayGoldToleranceGrams')}
        {number('Silver tray may differ by (grams)', 'traySilverToleranceGrams')}
        {number('Gold making ₹ per gram (if the item has none)', 'saleMakingGoldPerGram')}
        {number('Silver making ₹ per gram (if the item has none)', 'saleMakingSilverPerGram')}
        {number('Wastage % on a new bill line', 'saleWastagePct')}
        {number('Hallmark fee ₹ per piece', 'saleHallmarkRupees')}
        <label className="block text-xs text-muted space-y-1 sm:col-span-3">
          <span>Categories sold by weight from a lot (comma separated)</span>
          <input value={form.lotCategories} onChange={set('lotCategories')} placeholder="Payal, Bichiya" className={input} />
        </label>
        <label className="block text-xs text-muted space-y-1">
          <span>BIS registration number (printed on bills)</span>
          <input value={bisRegNo ?? shop.bisRegNo} onChange={(e) => setBisRegNo(e.target.value)} className={input} />
        </label>
        <label className="block text-xs text-muted space-y-1">
          <span>Sign out after minutes left alone (0 = never)</span>
          <input type="number" min="0" value={idle ?? ''} onChange={(e) => setIdle(e.target.value)} className={input} />
        </label>
        <label className="block text-xs text-muted space-y-1 sm:col-span-3">
          <span>Terms printed at the foot of the bill</span>
          <textarea value={terms ?? shop.terms} onChange={(e) => setTerms(e.target.value)} rows={2} className={input} />
        </label>
      </div>
      <fieldset className="space-y-1">
        <legend className="text-xs text-muted">Names on papers</legend>
        {([
          ['girviShopName', 'Show the shop name on girvi tickets and receipts'],
          ['vendorShopName', 'Show the shop name on vendor girvi slips'],
          ['vendorFinancierName', 'Show the financier’s name on vendor girvi slips'],
          ['vendorCustomerNames', 'Show customer names on vendor girvi slips'],
        ] as const).map(([key, text]) => (
          <label key={key} className="flex items-center gap-2 min-h-[44px] text-sm text-ink">
            <input type="checkbox" className="h-5 w-5" checked={branding[key]} onChange={(e) => setChosenBranding({ ...branding, [key]: e.target.checked })} />
            {text}
          </label>
        ))}
      </fieldset>
      {message && <p className="text-sm text-ink" role="status">{message}</p>}
      <button type="button" onClick={save} disabled={saving} className="min-h-[48px] px-5 rounded-2xl bg-primary text-on-primary text-sm font-medium disabled:opacity-50">
        {saving ? 'Saving…' : 'Save shop rules'}
      </button>
    </section>
  );
}
