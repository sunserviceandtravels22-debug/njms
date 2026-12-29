// Implements: FR-CSH-01 | Screen: S-50 | Component: C-50 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §9
// Money in, money out or moved: what it was for comes first, because that decides where
// it goes in the accounts.
import React, { useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { DraftBanner } from '@/components/ui/DraftBanner';
import { useDraft } from '@/lib/useDraft';
import { purposesFor, type Role } from '@/domain/cash/purposes';
import { todayInIndia } from '@/domain/dates';

export interface CashFormOptions {
  role: Role;
  accounts: { id: string; name: string }[];
  categories: { id: string; name: string }[];
  defaultCategories: string[];
}

export type Kind = 'IN' | 'OUT' | 'MOVE';

const field = 'w-full min-h-[48px] px-3 rounded-xl border border-hairline bg-canvas text-base text-ink';
const MODES = [
  ['CASH', 'Cash'],
  ['UPI', 'UPI'],
  ['CARD', 'Card'],
  ['BANK', 'Bank'],
  ['CHEQUE', 'Cheque'],
] as const;

export default function CashEntryForm({ kind, options, onClose, onSaved }: { kind: Kind; options: CashFormOptions; onClose: () => void; onSaved: (message: string) => void }) {
  const [purpose, setPurpose] = useState('');
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState('CASH');
  const [account, setAccount] = useState('');
  const [category, setCategory] = useState('');
  const [party, setParty] = useState('');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(todayInIndia());
  const [utr, setUtr] = useState('');
  const [chequeNo, setChequeNo] = useState('');
  const [from, setFrom] = useState('DRAWER');
  const [to, setTo] = useState(options.accounts[0]?.id ?? 'BANK');
  const [ask, setAsk] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  // One key for this entry, so a double tap saves once
  const key = useRef(crypto.randomUUID());

  const draftData = useMemo(
    () => ({ purpose, amount, mode, account, category, party, note, date, utr, chequeNo }),
    [purpose, amount, mode, account, category, party, note, date, utr, chequeNo],
  );
  const draft = useDraft('cash-entry', kind, draftData);

  const resume = () => {
    const d = draft.draftData;
    if (!d) return;
    setPurpose(d.purpose);
    setAmount(d.amount);
    setMode(d.mode);
    setAccount(d.account);
    setCategory(d.category);
    setParty(d.party);
    setNote(d.note);
    setDate(d.date);
    setUtr(d.utr);
    setChequeNo(d.chequeNo);
  };

  const choices = kind === 'MOVE' ? [] : purposesFor(kind, options.role);
  const chosen = choices.find((p) => p.key === purpose);
  const categories = options.categories.length
    ? options.categories
    : options.defaultCategories.map((name) => ({ id: `new:${name}`, name }));
  const pots = [{ id: 'DRAWER', name: 'Drawer (cash)' }, ...(options.accounts.length ? options.accounts : [{ id: 'BANK', name: 'Bank' }])];

  /** A category from the starting list is created the first time it is used. */
  const categoryId = async () => {
    if (!category.startsWith('new:')) return category || null;
    const res = await fetch('/api/v1/cash-txns/categories', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: category.slice(4), direction: 'OUT' }),
    });
    const json = await res.json();
    return json.data?.id ?? null;
  };

  const save = async (confirmed: boolean) => {
    setError('');
    if (!amount || Number(amount) <= 0) return setError('Enter the amount');
    if (kind !== 'MOVE' && !chosen) return setError('Choose what this was for');
    setSaving(true);
    try {
      const amountPaise = String(Math.round(Number(amount) * 100));
      const body =
        kind === 'MOVE'
          ? { move: { from, to }, amountPaise, businessDate: date, note, confirmed }
          : {
              direction: kind,
              purpose,
              amountPaise,
              mode,
              fundAccountId: account || options.accounts[0]?.id || null,
              categoryId: chosen!.hasCategory ? await categoryId() : null,
              party,
              note,
              businessDate: date,
              utr,
              chequeNo,
              confirmed,
            };
      const res = await fetch('/api/v1/cash-txns', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key.current },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (json.confirm) return setAsk(json.error);
      if (!json.ok) return setError(json.error || 'Could not save');
      await draft.discardDraft();
      onSaved(kind === 'MOVE' ? 'Money moved.' : 'Entry saved.');
    } catch {
      setError('No connection. Nothing was saved; your figures are kept here.');
    } finally {
      setSaving(false);
    }
  };

  const title = kind === 'IN' ? 'Money in' : kind === 'OUT' ? 'Money out' : 'Move money';

  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-[60] bg-black/50 flex items-end sm:items-center justify-center">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save(false);
        }}
        className="w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto bg-canvas rounded-t-2xl sm:rounded-2xl p-4 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-medium text-ink">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="h-11 w-11 flex items-center justify-center">
            <X className="w-5 h-5" />
          </button>
        </div>

        {draft.hasDraft && draft.draftData?.amount && !amount && (
          <DraftBanner timestamp={draft.draftTimestamp} onResume={resume} onDiscard={draft.discardDraft} />
        )}

        {kind === 'MOVE' ? (
          <div className="grid grid-cols-2 gap-2">
            {([['From', from, setFrom], ['To', to, setTo]] as const).map(([label, value, set]) => (
              <label key={label} className="block text-xs text-muted space-y-1">
                <span>{label}</span>
                <select value={value} onChange={(e) => set(e.target.value)} className={field}>
                  {pots.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        ) : (
          <fieldset>
            <legend className="text-xs text-muted mb-1">What is this for?</legend>
            <div className="grid grid-cols-2 gap-2">
              {choices.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  aria-pressed={purpose === p.key}
                  onClick={() => setPurpose(p.key)}
                  className={`min-h-[48px] px-2 rounded-xl border text-sm ${purpose === p.key ? 'bg-primary text-on-primary border-primary' : 'border-hairline text-ink'}`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            {chosen && (
              <p className="mt-1 text-xs text-muted">
                {chosen.profit === 'expense' ? 'Counted as an expense in profit.' : chosen.profit === 'income' ? 'Counted as income in profit.' : 'Not counted in profit.'}
              </p>
            )}
          </fieldset>
        )}

        <label className="block text-xs text-muted space-y-1">
          <span>Amount</span>
          <MoneyInput value={amount} onValue={(v) => { setAmount(v); setAsk(''); }} aria-label="Amount in rupees" />
        </label>

        {kind !== 'MOVE' && (
          <>
            <div role="group" aria-label="How it was paid" className="flex gap-1 overflow-x-auto">
              {MODES.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={mode === value}
                  onClick={() => setMode(value)}
                  className={`shrink-0 min-h-[44px] px-3 rounded-xl border text-sm ${mode === value ? 'bg-ink text-canvas border-ink' : 'border-hairline text-ink'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            {mode !== 'CASH' && options.accounts.length > 1 && (
              <label className="block text-xs text-muted space-y-1">
                <span>Bank account</span>
                <select value={account || options.accounts[0].id} onChange={(e) => setAccount(e.target.value)} className={field}>
                  {options.accounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.name}</option>
                  ))}
                </select>
              </label>
            )}
            {mode === 'CHEQUE' && (
              <input value={chequeNo} onChange={(e) => setChequeNo(e.target.value)} placeholder="Cheque number" aria-label="Cheque number" className={field} />
            )}
            {chosen?.hasCategory && (
              <label className="block text-xs text-muted space-y-1">
                <span>Kind of expense</span>
                <select value={category} onChange={(e) => setCategory(e.target.value)} className={field}>
                  <option value="">Not specified</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </label>
            )}
            <input value={party} onChange={(e) => setParty(e.target.value)} placeholder={chosen?.needsParty ? 'Who is it with? (needed)' : 'Who is it with?'} aria-label="Who it is with" className={field} />
          </>
        )}

        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note" aria-label="Note" className={field} />
        <div className="grid grid-cols-2 gap-2">
          <label className="block text-xs text-muted space-y-1">
            <span>Date</span>
            <input type="date" value={date} max={todayInIndia()} onChange={(e) => setDate(e.target.value)} className={field} />
          </label>
          {kind !== 'MOVE' && mode !== 'CASH' && (
            <label className="block text-xs text-muted space-y-1">
              <span>Reference (UTR)</span>
              <input value={utr} onChange={(e) => setUtr(e.target.value)} className={field} />
            </label>
          )}
        </div>
        {date !== todayInIndia() && <p className="text-xs text-danger">This will be entered on {date}, not today.</p>}

        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        {ask ? (
          <div role="alert" className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            <p>{ask}</p>
            <div className="flex gap-2">
              <button type="button" disabled={saving} onClick={() => save(true)} className="min-h-[44px] flex-1 rounded-xl bg-ink text-canvas">Save anyway</button>
              <button type="button" onClick={() => setAsk('')} className="min-h-[44px] flex-1 rounded-xl border border-hairline">Go back</button>
            </div>
          </div>
        ) : (
          <button type="submit" disabled={saving} className="w-full min-h-[52px] rounded-2xl bg-primary text-on-primary text-base font-medium disabled:opacity-50">
            {saving ? 'Saving…' : 'Save'}
          </button>
        )}
      </form>
    </div>
  );
}
