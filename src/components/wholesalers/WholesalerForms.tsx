// Implements: FR-PUR-01, FR-PUR-04, FR-PUR-08 | Screen: S-24 | Doc: docs/plans/2026-12-29-part1-wholesaler-metal-billing-plan.md §5
// The entry forms on a wholesaler's page: receive goods, cut a rate, pay, adjust.
import React, { useEffect, useRef, useState } from 'react';
import { useDraft } from '@/lib/useDraft';
import { todayInIndia } from '@/domain/dates';

export interface PartnerDefaults {
  id: string;
  goldActualPct: number;
  goldTouchPct: number;
  silverActualPct: number;
  silverTouchPct: number;
}

interface FormProps {
  partner: PartnerDefaults;
  balance: { goldGrams: number; silverGrams: number; rupees: number };
  onSaved: () => void;
}

const input = 'w-full min-h-[44px] px-3 rounded-xl border border-hairline bg-canvas text-base text-ink';
const label = 'block text-xs text-text-muted space-y-1';
const primary = 'min-h-[48px] px-5 rounded-2xl bg-primary text-on-primary text-sm font-medium disabled:opacity-50';
const secondary = 'min-h-[44px] px-4 rounded-2xl border border-hairline text-sm text-ink';
const num = (v: string) => Number(v) || 0;
const money = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

/** Save through one wholesaler route. Asks for the PIN only when the server wants it. */
export async function send(url: string, body: Record<string, unknown>, key: string): Promise<string> {
  const post = (extra: Record<string, unknown>) =>
    fetch(url, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
      body: JSON.stringify({ ...body, ...extra }),
    });
  try {
    let res = await post({});
    let json = await res.json();
    if (json.needsPin) {
      const pin = window.prompt('Enter your PIN');
      if (!pin) return 'Not saved: the PIN is needed.';
      res = await post({ pin });
      json = await res.json();
    }
    return json.ok ? '' : json.error || 'Could not save.';
  } catch {
    return 'No connection. Nothing was saved.';
  }
}

/** One key per attempt, so a double tap saves once. */
function useSaving(onSaved: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const key = useRef('');
  const save = async (url: string, body: Record<string, unknown>, after?: () => void) => {
    setBusy(true);
    setError('');
    key.current ||= `w-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const problem = await send(url, body, key.current);
    key.current = '';
    setBusy(false);
    if (problem) return setError(problem);
    after?.();
    onSaved();
  };
  return { busy, error, save };
}

/* ───────── Receive goods ───────── */

interface Line {
  name: string;
  category: string;
  metal: 'GOLD' | 'SILVER';
  purityPpt: string;
  pieces: string;
  grossGrams: string;
  stoneGrams: string;
  touchPct: string;
  makingCharged: string;
}

const blankLine = (p: PartnerDefaults, metal: 'GOLD' | 'SILVER' = 'GOLD'): Line => ({
  name: '',
  category: '',
  metal,
  purityPpt: String(metal === 'GOLD' ? 916 : Math.round(p.silverActualPct * 10)),
  pieces: '1',
  grossGrams: '',
  stoneGrams: '',
  touchPct: String(metal === 'GOLD' ? p.goldTouchPct : p.silverTouchPct),
  makingCharged: '',
});

export function ReceiveForm({ partner, onSaved }: FormProps) {
  const [form, setForm] = useState(() => ({
    date: todayInIndia(),
    vendorBillNo: '',
    goldRate: '',
    silverRate: '',
    rateFixed: false,
    gst: '',
    lines: [blankLine(partner)],
  }));
  const draft = useDraft('wholesaler-bill', partner.id, form);
  const { busy, error, save } = useSaving(onSaved);

  useEffect(() => {
    fetch('/api/v1/rates', { credentials: 'include' })
      .then((r) => r.json())
      .then((j) => {
        if (!j.summary?.hasDbRates) return;
        setForm((f) => ({ ...f, goldRate: f.goldRate || String(j.summary.gold24PerGram), silverRate: f.silverRate || String(j.summary.silver999PerGram) }));
      })
      .catch(() => {});
  }, []);

  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const setLine = (i: number, patch: Partial<Line>) => set({ lines: form.lines.map((l, n) => (n === i ? { ...l, ...patch } : l)) });

  const owed = (metal: 'GOLD' | 'SILVER') =>
    form.lines.filter((l) => l.metal === metal).reduce((n, l) => n + (Math.max(0, num(l.grossGrams) - num(l.stoneGrams)) * num(l.touchPct)) / 100, 0);
  const making = form.lines.reduce((n, l) => n + num(l.makingCharged), 0) + num(form.gst);

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        save(`/api/v1/wholesalers/${partner.id}/bills`, form, () => {
          draft.discardDraft();
          set({ vendorBillNo: '', gst: '', lines: [blankLine(partner)] });
        });
      }}
    >
      {draft.hasDraft && draft.draftData && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-ink">
          A bill was left unfinished.
          <button type="button" className={secondary} onClick={() => setForm(draft.draftData!)}>Continue it</button>
          <button type="button" className={secondary} onClick={draft.discardDraft}>Discard</button>
        </p>
      )}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <label className={label}><span>Date</span><input type="date" className={input} value={form.date} onChange={(e) => set({ date: e.target.value })} required /></label>
        <label className={label}><span>Their bill number</span><input className={input} value={form.vendorBillNo} onChange={(e) => set({ vendorBillNo: e.target.value })} /></label>
        <label className={label}><span>Gold rate today ₹/g (24K)</span><input type="number" step="0.01" min="0" className={input} value={form.goldRate} onChange={(e) => set({ goldRate: e.target.value })} /></label>
        <label className={label}><span>Silver rate today ₹/g</span><input type="number" step="0.01" min="0" className={input} value={form.silverRate} onChange={(e) => set({ silverRate: e.target.value })} /></label>
      </div>

      {form.lines.map((line, i) => (
        <fieldset key={i} className="rounded-xl border border-hairline p-3 grid grid-cols-2 sm:grid-cols-4 gap-2">
          <legend className="px-1 text-xs text-text-muted">Item {i + 1}</legend>
          <label className={label}><span>Name</span><input className={input} value={line.name} onChange={(e) => setLine(i, { name: e.target.value })} required /></label>
          <label className={label}><span>Category</span><input className={input} value={line.category} onChange={(e) => setLine(i, { category: e.target.value })} placeholder="Ring, Chain…" /></label>
          <label className={label}>
            <span>Metal</span>
            <select className={input} value={line.metal} onChange={(e) => {
              const next = blankLine(partner, e.target.value as Line['metal']);
              setLine(i, { metal: next.metal, purityPpt: next.purityPpt, touchPct: next.touchPct });
            }}>
              <option value="GOLD">Gold</option>
              <option value="SILVER">Silver</option>
            </select>
          </label>
          <label className={label}><span>Purity (916, 750…)</span><input type="number" min="1" max="1000" className={input} value={line.purityPpt} onChange={(e) => setLine(i, { purityPpt: e.target.value })} required /></label>
          <label className={label}><span>Pieces</span><input type="number" min="1" className={input} value={line.pieces} onChange={(e) => setLine(i, { pieces: e.target.value })} /></label>
          <label className={label}><span>Gross weight (g)</span><input type="number" step="0.001" min="0" className={input} value={line.grossGrams} onChange={(e) => setLine(i, { grossGrams: e.target.value })} required /></label>
          <label className={label}><span>Stone weight (g)</span><input type="number" step="0.001" min="0" className={input} value={line.stoneGrams} onChange={(e) => setLine(i, { stoneGrams: e.target.value })} /></label>
          <label className={label}><span>Their touch %</span><input type="number" step="0.1" min="0" className={input} value={line.touchPct} onChange={(e) => setLine(i, { touchPct: e.target.value })} required /></label>
          <label className={label}><span>Their making charge ₹</span><input type="number" step="0.01" min="0" className={input} value={line.makingCharged} onChange={(e) => setLine(i, { makingCharged: e.target.value })} /></label>
          {form.lines.length > 1 && (
            <button type="button" className={`${secondary} self-end`} onClick={() => set({ lines: form.lines.filter((_, n) => n !== i) })}>Remove</button>
          )}
        </fieldset>
      ))}
      <button type="button" className={secondary} onClick={() => set({ lines: [...form.lines, blankLine(partner, form.lines[form.lines.length - 1].metal)] })}>Add another item</button>

      <div className="grid grid-cols-2 gap-2">
        <label className={label}><span>GST on their bill ₹ (leave empty if none)</span><input type="number" step="0.01" min="0" className={input} value={form.gst} onChange={(e) => set({ gst: e.target.value })} /></label>
        <label className="flex items-center gap-2 text-sm text-ink min-h-[44px]">
          <input type="checkbox" className="h-5 w-5" checked={form.rateFixed} onChange={(e) => set({ rateFixed: e.target.checked })} />
          Rate is fixed today (not rate-open)
        </label>
      </div>

      <p className="text-sm text-ink">
        This bill adds <strong>{owed('GOLD').toFixed(3)} g gold</strong>
        {owed('SILVER') > 0 && <> and <strong>{owed('SILVER').toFixed(3)} g silver</strong></>} to what you owe
        {form.rateFixed ? ', fixed at today’s rate,' : ','} and {money(making)} in money.
      </p>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <button className={primary} disabled={busy}>{busy ? 'Saving…' : 'Save and add to stock'}</button>
    </form>
  );
}

/* ───────── Rate cut ───────── */

export function CutForm({ partner, balance, onSaved }: FormProps) {
  const [form, setForm] = useState(() => ({ date: todayInIndia(), metal: 'GOLD', fineGrams: '', rate: '', soldFirst: false, note: '' }));
  const { busy, error, save } = useSaving(onSaved);
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const open = form.metal === 'GOLD' ? balance.goldGrams : balance.silverGrams;
  const value = num(form.fineGrams) * num(form.rate);

  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save(`/api/v1/wholesalers/${partner.id}/cuts`, form, () => set({ fineGrams: '', note: '' })); }}>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <label className={label}><span>Date agreed</span><input type="date" className={input} value={form.date} onChange={(e) => set({ date: e.target.value })} required /></label>
        <label className={label}><span>Metal</span><select className={input} value={form.metal} onChange={(e) => set({ metal: e.target.value })}><option value="GOLD">Gold</option><option value="SILVER">Silver</option></select></label>
        <label className={label}><span>Fine grams to cut</span><input type="number" step="0.001" min="0" className={input} value={form.fineGrams} onChange={(e) => set({ fineGrams: e.target.value })} required /></label>
        <label className={label}><span>Rate agreed ₹/g</span><input type="number" step="0.01" min="0" className={input} value={form.rate} onChange={(e) => set({ rate: e.target.value })} required /></label>
      </div>
      {open > 0 && (
        <div className="flex flex-wrap gap-2">
          {[25, 50, 100].map((pct) => (
            <button key={pct} type="button" className={secondary} onClick={() => set({ fineGrams: ((open * pct) / 100).toFixed(3) })}>
              {pct === 100 ? 'All' : `${pct}%`}
            </button>
          ))}
        </div>
      )}
      <label className="flex items-center gap-2 text-sm text-ink min-h-[44px]">
        <input type="checkbox" className="h-5 w-5" checked={form.soldFirst} onChange={(e) => set({ soldFirst: e.target.checked })} />
        Cover sold items first (otherwise oldest bill first)
      </label>
      <label className={label}><span>Note</span><input className={input} value={form.note} onChange={(e) => set({ note: e.target.value })} /></label>
      <p className="text-sm text-ink">
        Grams owed {open.toFixed(3)} → <strong>{(open - num(form.fineGrams)).toFixed(3)}</strong> g. Rupees owed {money(balance.rupees)} → <strong>{money(balance.rupees + value)}</strong>.
      </p>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <button className={primary} disabled={busy}>{busy ? 'Saving…' : 'Save rate cut'}</button>
    </form>
  );
}

/* ───────── Payment ───────── */

const blankPay = { kind: 'MONEY', mode: 'CASH', amount: '', metal: 'GOLD', source: 'OLD_METAL', fineGrams: '', cost: '', against: 'GRAMS', rate: '' };

export function PayForm({ partner, balance, onSaved }: FormProps) {
  const [date, setDate] = useState(() => todayInIndia());
  const [note, setNote] = useState('');
  const [lines, setLines] = useState([blankPay]);
  const { busy, error, save } = useSaving(onSaved);
  const setLine = (i: number, patch: Partial<typeof blankPay>) => setLines((ls) => ls.map((l, n) => (n === i ? { ...l, ...patch } : l)));

  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save(`/api/v1/wholesalers/${partner.id}/payments`, { date, note, lines }, () => { setLines([blankPay]); setNote(''); }); }}>
      <div className="grid grid-cols-2 gap-2">
        <label className={label}><span>Date</span><input type="date" className={input} value={date} onChange={(e) => setDate(e.target.value)} required /></label>
        <label className={label}><span>Note</span><input className={input} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      </div>
      {lines.map((l, i) => (
        <fieldset key={i} className="rounded-xl border border-hairline p-3 grid grid-cols-2 sm:grid-cols-4 gap-2">
          <legend className="px-1 text-xs text-text-muted">Part {i + 1}</legend>
          <label className={label}>
            <span>Paid with</span>
            <select className={input} value={l.kind} onChange={(e) => setLine(i, { kind: e.target.value })}>
              <option value="MONEY">Cash, UPI or bank</option>
              <option value="METAL">Gold or silver</option>
            </select>
          </label>
          {l.kind === 'MONEY' ? (
            <>
              <label className={label}><span>Mode</span><select className={input} value={l.mode} onChange={(e) => setLine(i, { mode: e.target.value })}><option value="CASH">Cash</option><option value="UPI">UPI</option><option value="BANK">Bank</option></select></label>
              <label className={label}><span>Amount ₹</span><input type="number" step="0.01" min="0" className={input} value={l.amount} onChange={(e) => setLine(i, { amount: e.target.value })} required /></label>
            </>
          ) : (
            <>
              <label className={label}><span>Metal given</span><select className={input} value={l.metal} onChange={(e) => setLine(i, { metal: e.target.value })}><option value="GOLD">Gold</option><option value="SILVER">Silver</option></select></label>
              <label className={label}><span>From</span><select className={input} value={l.source} onChange={(e) => setLine(i, { source: e.target.value })}><option value="OLD_METAL">Old metal locker</option><option value="BULLION">Bar or bullion</option></select></label>
              <label className={label}><span>Fine grams (weight × tested purity)</span><input type="number" step="0.001" min="0" className={input} value={l.fineGrams} onChange={(e) => setLine(i, { fineGrams: e.target.value })} required /></label>
              <label className={label}><span>Counts against</span><select className={input} value={l.against} onChange={(e) => setLine(i, { against: e.target.value })}><option value="GRAMS">{l.metal === 'GOLD' ? 'Gold' : 'Silver'} grams</option><option value="RUPEES">Rupees owed</option></select></label>
              {l.against === 'RUPEES' && (
                <label className={label}><span>Rate they accept ₹/g</span><input type="number" step="0.01" min="0" className={input} value={l.rate} onChange={(e) => setLine(i, { rate: e.target.value })} required /></label>
              )}
              <label className={label}><span>What it cost you ₹ (empty = worked out)</span><input type="number" step="0.01" min="0" className={input} value={l.cost} onChange={(e) => setLine(i, { cost: e.target.value })} /></label>
            </>
          )}
          {lines.length > 1 && <button type="button" className={`${secondary} self-end`} onClick={() => setLines(lines.filter((_, n) => n !== i))}>Remove</button>}
        </fieldset>
      ))}
      <button type="button" className={secondary} onClick={() => setLines([...lines, blankPay])}>Add another part</button>
      <p className="text-sm text-text-muted">Now owed: {balance.goldGrams.toFixed(3)} g gold, {balance.silverGrams.toFixed(3)} g silver, {money(balance.rupees)}.</p>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <button className={primary} disabled={busy}>{busy ? 'Saving…' : 'Save payment'}</button>
    </form>
  );
}

/* ───────── Opening balance, discount, charge, correction ───────── */

export function AdjustForm({ partner, onSaved }: FormProps) {
  const [form, setForm] = useState(() => ({ date: todayInIndia(), kind: 'OPENING', metal: 'GOLD', fineGrams: '', rate: '', amount: '', note: '' }));
  const { busy, error, save } = useSaving(onSaved);
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save(`/api/v1/wholesalers/${partner.id}/adjustments`, form, () => set({ fineGrams: '', amount: '', note: '' })); }}>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        <label className={label}><span>What</span><select className={input} value={form.kind} onChange={(e) => set({ kind: e.target.value })}><option value="OPENING">Starting balance</option><option value="DISCOUNT">Their discount</option><option value="CHARGE">Their charge or interest</option><option value="CORRECTION">Correction</option></select></label>
        <label className={label}><span>Date</span><input type="date" className={input} value={form.date} onChange={(e) => set({ date: e.target.value })} required /></label>
        <label className={label}><span>Reason</span><input className={input} value={form.note} onChange={(e) => set({ note: e.target.value })} required={form.kind !== 'OPENING'} /></label>
        <label className={label}><span>Metal</span><select className={input} value={form.metal} onChange={(e) => set({ metal: e.target.value })}><option value="GOLD">Gold</option><option value="SILVER">Silver</option></select></label>
        <label className={label}><span>Grams (+ you owe more, − less)</span><input type="number" step="0.001" className={input} value={form.fineGrams} onChange={(e) => set({ fineGrams: e.target.value })} /></label>
        <label className={label}><span>Rate to book grams at ₹/g</span><input type="number" step="0.01" min="0" className={input} value={form.rate} onChange={(e) => set({ rate: e.target.value })} required={Boolean(num(form.fineGrams))} /></label>
        <label className={label}><span>Rupees (+ you owe more, − less)</span><input type="number" step="0.01" className={input} value={form.amount} onChange={(e) => set({ amount: e.target.value })} /></label>
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <button className={primary} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
    </form>
  );
}
