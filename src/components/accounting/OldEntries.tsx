'use client';
// Implements: FR-SET-03 | Screen: S-90 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §31
import React, { useEffect, useState } from 'react';

const input = 'w-full min-h-[44px] px-3 py-2 bg-surface-2 border border-border rounded-lg text-base text-text';
const blankItem = { name: '', metal: 'GOLD', purity: '22K', grossGrams: '', netGrams: '' };
const blank = {
  loanNo: '', loanDate: '', lentRupees: '', ratePerMonthPct: '', interestMode: 'COMPOUND_YEARLY',
  repaidRupees: '', interestPaidRupees: '', paidOn: '', owedRupees: '', agreementDate: '', promiseDate: '', note: '',
};

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-xs text-text-muted space-y-1">
      <span>{label}</span>
      {children}
    </label>
  );
}

export default function OldEntries({ locked, onSaved }: { locked: boolean; onSaved: () => void }) {
  const [type, setType] = useState<'GIRVI' | 'UDHARI'>('GIRVI');
  const [search, setSearch] = useState('');
  const [matches, setMatches] = useState<any[]>([]);
  const [customer, setCustomer] = useState<any>(null);
  const [form, setForm] = useState(blank);
  const [items, setItems] = useState([blankItem]);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (customer || search.trim().length < 2) return setMatches([]);
    const timer = setTimeout(async () => {
      const res = await fetch(`/api/v1/customers?search=${encodeURIComponent(search.trim())}&limit=8`, { credentials: 'include' });
      const json = await res.json();
      setMatches(Array.isArray(json.data) ? json.data : []);
    }, 300);
    return () => clearTimeout(timer);
  }, [search, customer]);

  const set = (key: keyof typeof blank) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));
  const setItem = (i: number, key: string, value: string) =>
    setItems((list) => list.map((it, n) => (n === i ? { ...it, [key]: value } : it)));

  const save = async () => {
    setSaving(true);
    setMessage('');
    try {
      const res = await fetch('/api/v1/accounting/opening-balances/entries', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          type,
          customerId: customer?.id,
          lentRupees: Number(form.lentRupees),
          ratePerMonthPct: Number(form.ratePerMonthPct),
          repaidRupees: Number(form.repaidRupees),
          interestPaidRupees: Number(form.interestPaidRupees),
          owedRupees: Number(form.owedRupees),
          items: items.map((it) => ({ ...it, grossGrams: Number(it.grossGrams), netGrams: Number(it.netGrams) })),
        }),
      });
      const json = await res.json();
      setMessage(json.ok ? json.message : json.error);
      if (json.ok) {
        setForm(blank);
        setItems([blankItem]);
        setCustomer(null);
        setSearch('');
        onSaved();
      }
    } catch {
      setMessage('No connection. Nothing was saved.');
    } finally {
      setSaving(false);
    }
  };

  const num = (label: string, key: keyof typeof blank) => (
    <Field label={label}>
      <input type="number" inputMode="decimal" min="0" value={form[key]} onChange={set(key)} className={input} />
    </Field>
  );
  const date = (label: string, key: keyof typeof blank) => (
    <Field label={label}>
      <input type="date" value={form[key]} onChange={set(key)} className={input} />
    </Field>
  );

  return (
    <section className="bg-surface border border-border rounded-xl p-4 space-y-3">
      <div>
        <h2 className="text-sm font-medium text-text">Old girvi and udhari, one customer at a time</h2>
        <p className="text-xs text-text-muted">
          Copy from your paper books. No cash is moved. Also enter the grand totals in the boxes above.
        </p>
      </div>
      {locked ? (
        <p className="text-xs text-text-muted">Opening balances are locked.</p>
      ) : (
        <>
          <div className="flex gap-2">
            {(['GIRVI', 'UDHARI'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setType(t)}
                className={`min-h-[44px] px-4 rounded-lg border text-sm ${type === t ? 'bg-primary text-white border-primary' : 'border-border text-text'}`}
              >
                {t === 'GIRVI' ? 'Old girvi loan' : 'Old udhari'}
              </button>
            ))}
          </div>

          <Field label="Customer (type name or phone)">
            <input
              value={customer ? `${customer.name} ${customer.phone || ''}` : search}
              onChange={(e) => {
                setCustomer(null);
                setSearch(e.target.value);
              }}
              className={input}
            />
          </Field>
          {matches.length > 0 && (
            <ul className="border border-border rounded-lg divide-y divide-border">
              {matches.map((c) => (
                <li key={c.id}>
                  <button type="button" onClick={() => setCustomer(c)} className="w-full min-h-[44px] px-3 text-left text-sm text-text">
                    {c.name} · {c.phone} {c.city ? `· ${c.city}` : ''}
                  </button>
                </li>
              ))}
            </ul>
          )}

          {type === 'GIRVI' ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <Field label="Paper girvi number (optional)">
                  <input value={form.loanNo} onChange={set('loanNo')} className={input} />
                </Field>
                {date('Date lent', 'loanDate')}
                {num('Amount lent (₹)', 'lentRupees')}
                {num('Interest % per month', 'ratePerMonthPct')}
                <Field label="Interest method">
                  <select value={form.interestMode} onChange={set('interestMode')} className={input}>
                    <option value="COMPOUND_YEARLY">Yearly compound</option>
                    <option value="COMPOUND_HALF_YEARLY">6-month compound</option>
                    <option value="COMPOUND_MONTHLY">Monthly compound</option>
                    <option value="SIMPLE">Simple</option>
                  </select>
                </Field>
                {num('Principal already repaid (₹)', 'repaidRupees')}
                {num('Interest already paid (₹)', 'interestPaidRupees')}
                {date('Date of last payment', 'paidOn')}
              </div>
              {items.map((it, i) => (
                <div key={i} className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  <Field label="Ornament">
                    <input value={it.name} onChange={(e) => setItem(i, 'name', e.target.value)} className={input} />
                  </Field>
                  <Field label="Metal">
                    <select value={it.metal} onChange={(e) => setItem(i, 'metal', e.target.value)} className={input}>
                      <option value="GOLD">Gold</option>
                      <option value="SILVER">Silver</option>
                    </select>
                  </Field>
                  <Field label="Purity">
                    <input value={it.purity} onChange={(e) => setItem(i, 'purity', e.target.value)} className={input} />
                  </Field>
                  <Field label="Gross g">
                    <input type="number" inputMode="decimal" value={it.grossGrams} onChange={(e) => setItem(i, 'grossGrams', e.target.value)} className={input} />
                  </Field>
                  <Field label="Net g">
                    <input type="number" inputMode="decimal" value={it.netGrams} onChange={(e) => setItem(i, 'netGrams', e.target.value)} className={input} />
                  </Field>
                </div>
              ))}
              <button type="button" onClick={() => setItems((l) => [...l, blankItem])} className="min-h-[44px] px-3 text-sm border border-border rounded-lg text-text">
                Add ornament
              </button>
            </>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {num('Amount still owed (₹)', 'owedRupees')}
              {date('Udhari date', 'agreementDate')}
              {date('Promised by', 'promiseDate')}
              {num('Interest % per month if late', 'ratePerMonthPct')}
              <Field label="Note (bill number etc.)">
                <input value={form.note} onChange={set('note')} className={input} />
              </Field>
            </div>
          )}

          {message && <p className="text-sm text-text" role="status">{message}</p>}
          <button type="button" onClick={save} disabled={saving} className="min-h-[44px] px-5 rounded-lg bg-primary text-white text-sm disabled:opacity-50">
            {saving ? 'Saving…' : 'Save entry'}
          </button>
        </>
      )}
    </section>
  );
}
