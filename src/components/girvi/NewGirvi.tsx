// Implements: FR-GIR-01, FR-GIR-14 | Screen: S-51 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §4
// A new loan in five steps: customer, ornaments, amount, pay out, check.
'use client';

import React, { useEffect, useRef, useState } from 'react';
import { CustomerOmniSelector, type CustomerOmniData } from '@/components/customers/CustomerOmniSelector';
import { RoomNote } from '@/components/customers/RoomNote';
import { LeverageMeter } from '@/components/girvi/LeverageMeter';
import { DraftBanner } from '@/components/common/DraftBanner';
import { useDraft } from '@/lib/useDraft';
import { useShopRules } from '@/lib/useShopRules';
import { leverage } from '@/domain/girvi/leverage';
import { calculateGirviItemValuation } from '@/domain/girvi/girviValuation';
import { todayInIndia } from '@/domain/dates';

export interface Ornament {
  id: string;
  metal: 'GOLD' | 'SILVER';
  ornamentType: string;
  purityPct: string;
  grossWeightGrams: string;
  stoneWeightGrams: string;
  huid: string;
  condition: string;
  locationId: string;
}

export const blankOrnament = (metal: 'GOLD' | 'SILVER' = 'GOLD'): Ornament => ({
  id: crypto.randomUUID(),
  metal,
  ornamentType: '',
  purityPct: metal === 'GOLD' ? '91.6' : '92.5',
  grossWeightGrams: '',
  stoneWeightGrams: '',
  huid: '',
  condition: '',
  locationId: '',
});

const STEPS = ['Customer', 'Ornaments', 'Amount', 'Pay out', 'Check'];
const PURITIES = { GOLD: [['24K', '99.9'], ['22K', '91.6'], ['18K', '75'], ['14K', '58.5']], SILVER: [['999', '99.9'], ['925', '92.5'], ['800', '80'], ['Local', '60']] } as const;
const rs = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
const field = 'w-full min-h-[44px] px-3 rounded-xl border border-hairline bg-canvas text-base text-ink';
const button = 'min-h-[44px] px-4 rounded-xl border border-hairline text-sm text-ink disabled:opacity-40';
const tick = 'flex items-center gap-3 min-h-[44px] text-sm text-ink';

const inTwoYears = (from: string) => `${Number(from.slice(0, 4)) + 2}${from.slice(4)}`;

export function NewGirvi({
  rates,
  preset,
  onClose,
  onSaved,
}: {
  rates: { gold: number; silver: number; rateDate: string | null; isToday: boolean };
  /** Filled in from the calculator */
  preset?: { ornament: Partial<Ornament>; principal: string } | null;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const shop = useShopRules();
  const [step, setStep] = useState(0);
  const [customer, setCustomer] = useState<CustomerOmniData | null>(null);
  const [ornaments, setOrnaments] = useState<Ornament[]>(() => [{ ...blankOrnament(preset?.ornament.metal), ...preset?.ornament }]);
  const [terms, setTerms] = useState({
    principal: preset?.principal ?? '',
    rate: '',
    mode: '',
    loanDate: todayInIndia(),
    dueDate: inTwoYears(todayInIndia()),
    minMonths: '1',
    interestNow: '',
    charge: '',
    opening: false,
  });
  const [pay, setPay] = useState({ cash: '', bank: '', upi: '' });
  const [more, setMore] = useState({ seal: '', consent: true, nomineeName: '', nomineePhone: '', presenter: '', guardian: '', goldRate: '', silverRate: '' });
  const [places, setPlaces] = useState<Array<{ id: string; path: string; code: string | null; purpose: string; type: string }>>([]);
  const [suggest, setSuggest] = useState<{ most: number; usual: number; careful: number } | null>(null);
  const [drawer, setDrawer] = useState<number | null>(null);
  const [udhari, setUdhari] = useState(0);
  const [clearUdhari, setClearUdhari] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const saveKey = useRef(crypto.randomUUID());

  const draft = useDraft('girvi-new', 'new', {
    customer,
    ornaments,
    terms: { principal: terms.principal, rate: terms.rate, mode: terms.mode, minMonths: terms.minMonths },
    seal: more.seal,
    principal: terms.principal,
  });
  const restore = () => {
    const d = draft.draftData;
    if (!d) return;
    setCustomer(d.customer);
    setOrnaments(d.ornaments);
    setTerms((t) => ({ ...t, ...d.terms }));
    setMore((m) => ({ ...m, seal: d.seal }));
  };

  useEffect(() => {
    fetch('/api/v1/locations', { credentials: 'include' })
      .then((r) => r.json())
      .then((j) => j.ok && setPlaces(j.data.filter((l: any) => l.purpose !== 'STOCK' && l.type !== 'VENDOR')))
      .catch(() => undefined);
    fetch('/api/v1/day', { credentials: 'include' })
      .then((r) => r.json())
      .then((j) => j.ok && setDrawer(Number(j.data.expectedPaise) / 100))
      .catch(() => undefined);
  }, []);

  const goldRate = Number(more.goldRate) || rates.gold;
  const silverRate = Number(more.silverRate) || rates.silver;
  const rows = ornaments.map((o) => {
    const calc = calculateGirviItemValuation({
      metal: o.metal,
      grossWeightGrams: Number(o.grossWeightGrams) || 0,
      stoneDeductionGrams: Number(o.stoneWeightGrams) || 0,
      purityPct: Math.min(100, Number(o.purityPct) || 0),
      fineRateRupeesPerGram: o.metal === 'SILVER' ? silverRate : goldRate,
    });
    return { o, value: calc.fullMetalValueRupees };
  });
  const filled = rows.filter((r) => r.o.ornamentType.trim() && Number(r.o.grossWeightGrams) > 0);
  const value = filled.reduce((n, r) => n + r.value, 0);
  const goldValue = filled.filter((r) => r.o.metal === 'GOLD').reduce((n, r) => n + r.value, 0);
  const principal = Number(terms.principal) || 0;
  const allSilver = filled.length > 0 && filled.every((r) => r.o.metal === 'SILVER');
  const rate = terms.rate === '' ? (allSilver ? shop.girviSilverRatePct : shop.girviRatePct) : Number(terms.rate);
  const mode = terms.mode || shop.girviInterestMode;
  const meter = leverage({ valuePaise: BigInt(Math.round(value * 100)), principalPaise: BigInt(Math.round(principal * 100)), interestPaise: 0n, limitPct: shop.girviLtvPct });
  const split = (Number(pay.cash) || 0) + (Number(pay.bank) || 0) + (Number(pay.upi) || 0);
  // With nothing typed, the whole amount goes out in cash
  const cashOut = split > 0 ? Number(pay.cash) || 0 : principal;

  // What this customer can be lent, with these ornaments added
  useEffect(() => {
    setSuggest(null);
    if (!customer?.id || !value) return;
    const timer = setTimeout(async () => {
      const json = await (await fetch(`/api/v1/customers/${customer.id}/position?newGold=${Math.round(goldValue * 100)}&newSilver=${Math.round((value - goldValue) * 100)}`, { credentials: 'include' })).json();
      if (json.ok && json.data.suggestions) setSuggest({ most: json.data.suggestions.most / 100, usual: json.data.suggestions.usual / 100, careful: json.data.suggestions.careful / 100 });
    }, 400);
    return () => clearTimeout(timer);
  }, [customer?.id, value, goldValue]);

  useEffect(() => {
    setUdhari(0);
    setClearUdhari(false);
    if (!customer?.id) return;
    fetch(`/api/v1/customers/${customer.id}/position`, { credentials: 'include' })
      .then((r) => r.json())
      .then((j) => j.ok && setUdhari((j.data.input?.udhariPaise ?? 0) / 100))
      .catch(() => undefined);
  }, [customer?.id]);

  const update = (id: string, patch: Partial<Ornament>) => setOrnaments((list) => list.map((o) => (o.id === id ? { ...o, ...patch } : o)));
  const risky = customer && ((customer as any).tag === 'BLOCKED' || (customer as any).tag === 'RISK');

  const problem = (at: number) => {
    if (at === 0 && !customer) return 'Choose or add the customer';
    if (at === 1 && !filled.length) return 'Add at least one ornament with its name and weight';
    if (at === 2 && !(principal > 0)) return 'Enter the amount';
    if (at === 3 && split > 0 && Math.abs(split - principal) > 0.005) return 'Cash, bank and UPI must add up to the amount';
    return '';
  };
  const go = (to: number) => {
    for (let at = 0; at < to; at++) {
      const p = problem(at);
      if (p) {
        setStep(at);
        return setError(p);
      }
    }
    setError('');
    setStep(to);
  };

  const save = async (extra: Record<string, unknown> = {}) => {
    setSaving(true);
    setError('');
    let json: any;
    try {
      const res = await fetch('/api/v1/girvi', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': saveKey.current },
        body: JSON.stringify({
          customerId: customer!.id,
          customer: customer!.id ? undefined : customer,
          principalRupees: principal,
          interestRatePerMonthPct: rate,
          interestMode: mode,
          minMonths: Number(terms.minMonths) || 1,
          loanDate: terms.loanDate,
          dueDate: terms.dueDate,
          ...(split > 0 ? { cashRupees: pay.cash || 0, bankRupees: pay.bank || 0, upiRupees: pay.upi || 0 } : {}),
          interestNowRupees: Number(terms.interestNow) || 0,
          chargeRupees: Number(terms.charge) || 0,
          openingRecord: terms.opening,
          setOffUdhariRupees: clearUdhari ? Math.min(udhari, principal) : 0,
          packetSealNo: more.seal,
          repledgeConsent: more.consent,
          nomineeName: more.nomineeName,
          nomineePhone: more.nomineePhone,
          presenter: more.presenter,
          guardian: more.guardian,
          items: filled.map(({ o }) => ({
            ornamentType: o.ornamentType.trim(),
            metal: o.metal,
            purity: PURITIES[o.metal].find(([, pct]) => pct === o.purityPct)?.[0] ?? `${o.purityPct}%`,
            purityPct: Number(o.purityPct),
            rateRupeesPerGram: o.metal === 'SILVER' ? silverRate : goldRate,
            grossWeightGrams: Number(o.grossWeightGrams),
            stoneWeightGrams: Number(o.stoneWeightGrams) || 0,
            huid: o.huid.trim() || undefined,
            defectType: o.condition.trim() || undefined,
            locationId: o.locationId || undefined,
          })),
          ...extra,
        }),
      });
      json = await res.json();
    } catch {
      setSaving(false);
      return setError('No connection. It may not be saved: press Save again, it will not make two.');
    }
    setSaving(false);
    if (json.code === 'ABOVE_ROOM') {
      const reason = window.prompt(json.error);
      if (!reason?.trim()) return;
      const ownerPin = window.prompt('Owner PIN (leave empty if you are the owner)') || undefined;
      return save({ ...extra, aboveRoomReason: reason.trim(), ownerPin });
    }
    if (json.code === 'OWNER_PIN') {
      const ownerPin = window.prompt(json.error);
      if (ownerPin) return save({ ...extra, ownerPin });
      return;
    }
    if (!json.ok) return setError(json.error || 'Could not save');
    await draft.discardDraft();
    onSaved(json.data.id);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center sm:p-4">
      <div className="bg-canvas w-full max-w-2xl h-[100dvh] sm:h-auto sm:max-h-[92dvh] flex flex-col sm:rounded-2xl">
        <header className="p-3 border-b border-hairline space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-medium text-ink">New girvi loan</h2>
            <button type="button" className={button} onClick={onClose}>Close</button>
          </div>
          <ol className="flex gap-1">
            {STEPS.map((label, i) => (
              <li key={label} className="flex-1">
                <button type="button" className={`w-full min-h-[44px] rounded-lg text-xs ${i === step ? 'bg-ink text-white' : i < step ? 'bg-surface-2 text-ink' : 'text-muted'}`} onClick={() => go(i)} aria-current={i === step ? 'step' : undefined}>
                  {i + 1}. {label}
                </button>
              </li>
            ))}
          </ol>
        </header>

        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          <DraftBanner show={draft.hasDraft && !customer && !principal} at={draft.draftTimestamp} onContinue={restore} onDiscard={draft.discardDraft} />

          {step === 0 && (
            <>
              <CustomerOmniSelector selectedCustomer={customer} onSelectCustomer={setCustomer} title="Search by name, phone or father's name" required />
              {risky && <p className="rounded-xl border border-danger p-3 text-sm text-danger">⚠ This customer is marked {(customer as any).tag.toLowerCase()}. The owner decides.</p>}
              <RoomNote customerId={customer?.id} />
              <label className="block text-xs text-muted">If someone else has brought the ornaments, their name<input className={field} value={more.presenter} onChange={(e) => setMore({ ...more, presenter: e.target.value })} /></label>
              <label className="block text-xs text-muted">If the customer is under 18, the guardian<input className={field} value={more.guardian} onChange={(e) => setMore({ ...more, guardian: e.target.value })} /></label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block text-xs text-muted">Nominee<input className={field} value={more.nomineeName} onChange={(e) => setMore({ ...more, nomineeName: e.target.value })} /></label>
                <label className="block text-xs text-muted">Nominee’s phone<input className={field} inputMode="tel" value={more.nomineePhone} onChange={(e) => setMore({ ...more, nomineePhone: e.target.value })} /></label>
              </div>
            </>
          )}

          {step === 1 && (
            <>
              <p className={`text-xs ${rates.isToday ? 'text-muted' : 'text-danger'}`}>
                Gold {rs(goldRate)}/g fine · silver {rs(silverRate)}/g{!rates.isToday && (rates.rateDate ? ` · rate of ${rates.rateDate.split('-').reverse().join('/')}, not today's` : ' · no rate set')}
              </p>
              {ornaments.map((o, index) => (
                <section key={o.id} className="rounded-xl border border-hairline p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-ink">Ornament {index + 1}</span>
                    <span className="text-sm text-ink">{rs(rows[index].value)}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-xs text-muted col-span-2">Name<input className={field} value={o.ornamentType} onChange={(e) => update(o.id, { ornamentType: e.target.value })} placeholder="Chain, kada, payal…" /></label>
                    <label className="text-xs text-muted">
                      Metal
                      <select className={field} value={o.metal} onChange={(e) => update(o.id, { metal: e.target.value as Ornament['metal'], purityPct: e.target.value === 'GOLD' ? '91.6' : '92.5' })}>
                        <option value="GOLD">Gold</option>
                        <option value="SILVER">Silver</option>
                      </select>
                    </label>
                    <label className="text-xs text-muted">Purity tested (%)<input className={field} type="number" inputMode="decimal" step="0.1" value={o.purityPct} onChange={(e) => update(o.id, { purityPct: e.target.value })} /></label>
                    <div className="col-span-2 flex flex-wrap gap-2">
                      {PURITIES[o.metal].map(([name, pct]) => (
                        <button key={name} type="button" className={`${button} ${o.purityPct === pct ? 'bg-ink text-white' : ''}`} onClick={() => update(o.id, { purityPct: pct })}>{name}</button>
                      ))}
                    </div>
                    <label className="text-xs text-muted">Gross weight (g)<input className={field} type="number" inputMode="decimal" step="0.001" value={o.grossWeightGrams} onChange={(e) => update(o.id, { grossWeightGrams: e.target.value })} /></label>
                    <label className="text-xs text-muted">Stone or wax (g)<input className={field} type="number" inputMode="decimal" step="0.001" value={o.stoneWeightGrams} onChange={(e) => update(o.id, { stoneWeightGrams: e.target.value })} /></label>
                    <label className="text-xs text-muted">HUID<input className={field} value={o.huid} onChange={(e) => update(o.id, { huid: e.target.value.toUpperCase() })} /></label>
                    <label className="text-xs text-muted">Condition<input className={field} value={o.condition} onChange={(e) => update(o.id, { condition: e.target.value })} placeholder="Bent, stone missing…" /></label>
                    <label className="text-xs text-muted col-span-2">
                      Kept in
                      <select className={field} value={o.locationId} onChange={(e) => update(o.id, { locationId: e.target.value })}>
                        <option value="">The main vault</option>
                        {places.map((p) => (
                          <option key={p.id} value={p.id}>{p.code ? `${p.code} · ` : ''}{p.path}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" className={button} onClick={() => setOrnaments((list) => [...list, { ...o, id: crypto.randomUUID(), huid: '' }])}>Same again</button>
                    {ornaments.length > 1 && <button type="button" className={`${button} text-danger`} onClick={() => setOrnaments((list) => list.filter((x) => x.id !== o.id))}>Remove</button>}
                  </div>
                </section>
              ))}
              <button type="button" className={`${button} w-full`} onClick={() => setOrnaments((list) => [...list, { ...blankOrnament(list[list.length - 1]?.metal), locationId: list[list.length - 1]?.locationId ?? '' }])}>Add an ornament</button>
              <details className="text-sm">
                <summary className="min-h-[44px] flex items-center text-link">Use another rate for this loan</summary>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-xs text-muted">Gold ₹/g<input className={field} type="number" inputMode="decimal" value={more.goldRate} placeholder={String(rates.gold)} onChange={(e) => setMore({ ...more, goldRate: e.target.value })} /></label>
                  <label className="text-xs text-muted">Silver ₹/g<input className={field} type="number" inputMode="decimal" value={more.silverRate} placeholder={String(rates.silver)} onChange={(e) => setMore({ ...more, silverRate: e.target.value })} /></label>
                </div>
              </details>
              <p className="text-sm font-medium text-ink">{filled.length} ornament(s) · metal value {rs(value)}</p>
            </>
          )}

          {step === 2 && (
            <>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ['Careful', suggest?.careful ?? (value * shop.girviLtvPct * 0.75) / 100],
                    ['Usual', suggest?.usual ?? (value * shop.girviLtvPct * 0.9) / 100],
                    ['Most', suggest?.most ?? (value * shop.girviLtvPct) / 100],
                  ] as const
                ).map(([label, amount]) => (
                  <button key={label} type="button" className="rounded-xl border border-hairline p-2 text-left" onClick={() => setTerms({ ...terms, principal: String(Math.floor(amount / 100) * 100) })}>
                    <span className="block text-xs text-muted">{label}</span>
                    <span className="block text-sm text-ink">{rs(Math.floor(amount / 100) * 100)}</span>
                  </button>
                ))}
              </div>
              <label className="block text-xs text-muted">Amount (₹)<input className={`${field} text-lg`} type="number" inputMode="decimal" value={terms.principal} onChange={(e) => setTerms({ ...terms, principal: e.target.value })} /></label>
              {value > 0 && <LeverageMeter leveragePct={meter.leveragePct} limitPct={shop.girviLtvPct} band={meter.band} roomRupees={Number(meter.roomPaise) / 100} />}
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs text-muted">Interest % a month<input className={field} type="number" inputMode="decimal" step="0.05" value={terms.rate} placeholder={String(rate)} onChange={(e) => setTerms({ ...terms, rate: e.target.value })} /></label>
                <label className="text-xs text-muted">
                  Method
                  <select className={field} value={mode} onChange={(e) => setTerms({ ...terms, mode: e.target.value })}>
                    <option value="SIMPLE">Simple</option>
                    <option value="COMPOUND_YEARLY">Compounded yearly</option>
                    <option value="COMPOUND_HALF_YEARLY">Compounded half-yearly</option>
                    <option value="COMPOUND_MONTHLY">Compounded monthly</option>
                  </select>
                </label>
                <label className="text-xs text-muted">Loan date<input className={field} type="date" max={todayInIndia()} value={terms.loanDate} onChange={(e) => setTerms({ ...terms, loanDate: e.target.value, dueDate: inTwoYears(e.target.value) })} /></label>
                <label className="text-xs text-muted">Due date<input className={field} type="date" value={terms.dueDate} onChange={(e) => setTerms({ ...terms, dueDate: e.target.value })} /></label>
                <label className="text-xs text-muted">Minimum months<input className={field} type="number" inputMode="numeric" min="0" value={terms.minMonths} onChange={(e) => setTerms({ ...terms, minMonths: e.target.value })} /></label>
                <label className="text-xs text-muted">Interest taken now (₹)<input className={field} type="number" inputMode="decimal" value={terms.interestNow} onChange={(e) => setTerms({ ...terms, interestNow: e.target.value })} /></label>
                <label className="text-xs text-muted">Charge (₹)<input className={field} type="number" inputMode="decimal" value={terms.charge} onChange={(e) => setTerms({ ...terms, charge: e.target.value })} /></label>
              </div>
              <label className={tick}>
                <input type="checkbox" className="w-5 h-5" checked={terms.opening} onChange={(e) => setTerms({ ...terms, opening: e.target.checked })} />
                Old paper ticket: record it without paying money out today
              </label>
            </>
          )}

          {step === 3 && (
            <>
              <p className="text-sm text-ink">Paying out {rs(principal)}{terms.opening ? ' — nothing today, this is an old ticket' : ''}</p>
              {!terms.opening && (
                <>
                  <div className="grid grid-cols-3 gap-2">
                    {(['cash', 'bank', 'upi'] as const).map((k) => (
                      <label key={k} className="text-xs text-muted">{k === 'upi' ? 'UPI' : k === 'bank' ? 'Bank' : 'Cash'} (₹)<input className={field} type="number" inputMode="decimal" value={pay[k]} placeholder={k === 'cash' ? String(principal) : ''} onChange={(e) => setPay({ ...pay, [k]: e.target.value })} /></label>
                    ))}
                  </div>
                  {udhari > 0 && (
                    <label className={tick}>
                      <input type="checkbox" className="w-5 h-5" checked={clearUdhari} onChange={(e) => setClearUdhari(e.target.checked)} />
                      Clear udhari {rs(Math.min(udhari, principal))} out of this money (they take {rs(principal - Math.min(udhari, principal))})
                    </label>
                  )}
                  {drawer !== null && cashOut - (clearUdhari ? Math.min(udhari, principal) : 0) > drawer && (
                    <p className="text-sm text-danger">The drawer should hold {rs(drawer)}, less than {rs(cashOut)} in cash. Use bank or UPI, or check the drawer.</p>
                  )}
                </>
              )}
            </>
          )}

          {step === 4 && (
            <>
              <section className="rounded-xl border border-hairline p-3 space-y-1 text-sm">
                <p className="text-ink font-medium">{customer?.name} {customer?.phone ? `· ${customer.phone}` : ''}</p>
                {filled.map(({ o, value: v }) => (
                  <p key={o.id} className="flex justify-between gap-3 text-muted">
                    <span>{o.ornamentType} · {o.grossWeightGrams} g at {o.purityPct}%</span>
                    <span>{rs(v)}</span>
                  </p>
                ))}
                <p className="flex justify-between gap-3 text-ink font-medium"><span>Loan</span><span>{rs(principal)}</span></p>
                <p className="text-muted">{rate}% a month · due {terms.dueDate.split('-').reverse().join('/')}</p>
                {value > 0 && <LeverageMeter leveragePct={meter.leveragePct} limitPct={shop.girviLtvPct} band={meter.band} compact />}
              </section>
              <label className="block text-xs text-muted">Packet seal number<input className={field} value={more.seal} onChange={(e) => setMore({ ...more, seal: e.target.value })} /></label>
              <label className={tick}>
                <input type="checkbox" className="w-5 h-5" checked={more.consent} onChange={(e) => setMore({ ...more, consent: e.target.checked })} />
                The customer agrees the shop may place these with a financier
              </label>
            </>
          )}
        </div>

        <footer className="p-3 border-t border-hairline space-y-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {error && <p className="text-sm text-danger" role="alert">{error}</p>}
          <div className="flex gap-2">
            {step > 0 && <button type="button" className={button} onClick={() => go(step - 1)}>Back</button>}
            {step < STEPS.length - 1 ? (
              <button type="button" className="flex-1 min-h-[48px] rounded-xl bg-ink text-white text-base" onClick={() => go(step + 1)}>Next</button>
            ) : (
              <button type="button" className="flex-1 min-h-[48px] rounded-xl bg-ink text-white text-base disabled:opacity-40" disabled={saving} onClick={() => save()}>{saving ? 'Saving…' : 'Save and print ticket'}</button>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
}
