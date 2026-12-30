// Implements: FR-CUS-09 | Screen: S-21 | Component: C-24 | Doc: docs/plans/2026-12-30-part10c-customer-360-lending-room.md §3
// "Can we lend them more?" in one card: the answer, why, where it comes from, and what if.
'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { LeverageMeter } from '@/components/girvi/LeverageMeter';
import { leverage } from '@/domain/girvi/leverage';
import { answer, extraValueNeeded, mustPayToRelease, position, suggestions, type LendingInput } from '@/domain/lending/position';

const rs = (paise: number) => `₹${Math.round(paise / 100).toLocaleString('en-IN')}`;
const field = 'w-full min-h-[44px] px-3 rounded-xl border border-hairline bg-canvas text-base text-ink';
const button = 'min-h-[44px] px-4 rounded-xl border border-hairline text-sm text-ink';

const ANSWER = {
  YES: (n: number) => ({ text: `Can lend up to ${rs(n)}`, tone: 'text-success', symbol: '✓' }),
  YES_AFTER: (n: number) => ({ text: `Yes, up to ${rs(n)}, after settling what is below`, tone: 'text-amber-700', symbol: '●' }),
  NEW_ORNAMENTS: () => ({ text: 'Only against new ornaments', tone: 'text-amber-700', symbol: '●' }),
  OVER: (n: number) => ({ text: `No: over the limit by ${rs(n)}`, tone: 'text-danger', symbol: '▲' }),
  UNSECURED: (n: number) => ({ text: `Nothing held. Unsecured ${rs(n)}`, tone: 'text-danger', symbol: '⚠' }),
};

export function LendingCard({ customerId }: { customerId: string }) {
  const [data, setData] = useState<any>(null);
  const [open, setOpen] = useState<'NONE' | 'DETAIL' | 'WHATIF'>('NONE');

  const load = useCallback(async () => {
    const json = await (await fetch(`/api/v1/customers/${customerId}/position`, { credentials: 'include' })).json();
    if (json.ok) setData(json.data);
  }, [customerId]);

  useEffect(() => {
    load().catch(() => undefined);
  }, [load]);

  const change = async (body: Record<string, unknown>) => {
    const json = await (
      await fetch(`/api/v1/customers/${customerId}/position`, { method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    ).json();
    if (!json.ok) alert(json.error);
    load();
  };

  if (!data) return null;
  const nothing = data.owedPaise === 0 && (data.limited || data.valuePaise === 0);
  const shown = ANSWER[data.answer.kind as keyof typeof ANSWER](data.answer.amountPaise);

  return (
    <section className="rounded-2xl border border-hairline p-4 space-y-3 print:hidden" aria-label="Lending">
      <p className={`text-lg font-medium ${nothing ? 'text-ink' : shown.tone}`}>
        {nothing ? 'Nothing owed and nothing held' : `${shown.symbol} ${shown.text}`}
      </p>

      {data.limited ? (
        <p className="text-sm text-muted">Owes {rs(data.owedPaise)} in all.</p>
      ) : (
        data.valuePaise > 0 && (
          <>
            <LeverageMeter
              leveragePct={data.coverPct}
              limitPct={data.input.goldLimitPct}
              band={leverage({ valuePaise: BigInt(data.valuePaise), principalPaise: BigInt(data.owedPaise), interestPaise: 0n, limitPct: data.input.goldLimitPct }).band}
              compact
            />
            <p className="text-sm text-muted">
              Owes {rs(data.owedPaise)} against {rs(data.valuePaise)} of metal
              {data.answer.kind.startsWith('YES') && ` · usual ${rs(data.suggestions.usual)} · careful ${rs(data.suggestions.careful)}`}
            </p>
          </>
        )
      )}

      {data.blockers.length > 0 && (
        <ul className="text-sm text-ink list-disc pl-5">
          {data.blockers.map((b: string) => (
            <li key={b}>{b}</li>
          ))}
        </ul>
      )}
      {!data.limited && data.notes.length > 0 && (
        <ul className="text-xs text-muted list-disc pl-5">
          {data.notes.map((n: string) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}

      {!data.limited && (
        <>
          <div className="flex flex-wrap gap-2">
            <Link href="/girvi" className={`${button} inline-flex items-center`}>Lend</Link>
            <button type="button" className={button} aria-expanded={open === 'DETAIL'} onClick={() => setOpen(open === 'DETAIL' ? 'NONE' : 'DETAIL')}>Owed and held</button>
            <button type="button" className={button} aria-expanded={open === 'WHATIF'} onClick={() => setOpen(open === 'WHATIF' ? 'NONE' : 'WHATIF')}>What if…</button>
          </div>
          {open === 'DETAIL' && <Detail data={data} change={change} />}
          {open === 'WHATIF' && <WhatIf data={data} />}
        </>
      )}
    </section>
  );
}

function Line({ label, value, strong = false }: { label: React.ReactNode; value: string; strong?: boolean }) {
  return (
    <p className={`flex justify-between gap-3 py-1 text-sm ${strong ? 'font-medium text-ink' : 'text-muted'}`}>
      <span className="min-w-0 break-words">{label}</span>
      <span className="shrink-0 tabular-nums text-ink">{value}</span>
    </p>
  );
}

function Detail({ data, change }: { data: any; change: (body: Record<string, unknown>) => void }) {
  const i: LendingInput = data.input;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div>
        <h3 className="text-sm font-medium text-ink">What they owe</h3>
        {data.tickets.map((t: any) => (
          <Line key={t.id} label={`${t.loanNo}: ${rs(t.principalPaise)} + ${rs(t.interestPaise)} interest`} value={rs(t.principalPaise + t.interestPaise)} />
        ))}
        {data.udhari.map((u: any) => (
          <Line key={u.id} label={`Udhari ${u.creditNo}${u.daysLate ? ` · ${u.daysLate}d late` : ''}`} value={rs(u.totalPaise)} />
        ))}
        {i.shortfallPaise > 0 && <Line label="Short after auction" value={rs(i.shortfallPaise)} />}
        {i.freeAdvancePaise > 0 && <Line label="Less: their advance with us" value={`−${rs(i.freeAdvancePaise)}`} />}
        {i.surplusOwedPaise > 0 && <Line label="Less: auction surplus owed to them" value={`−${rs(i.surplusOwedPaise)}`} />}
        <Line label="Owed" value={rs(data.owedPaise)} strong />
        <Line label={`Ceiling (${i.goldLimitPct}% gold, ${i.silverLimitPct}% silver)`} value={rs(data.ceilingPaise)} />
        <Line label={data.roomPaise >= 0 ? 'Room' : 'Over'} value={rs(Math.abs(data.roomPaise))} strong />
      </div>
      <div>
        <h3 className="text-sm font-medium text-ink">What you hold</h3>
        {data.tickets.length === 0 && <p className="text-sm text-muted">No ornaments.</p>}
        {data.tickets.map((t: any) => (
          <div key={t.id} className="pb-2">
            <p className="text-xs text-muted">
              {t.loanNo}
              {t.coverPct !== null && ` · ${t.coverPct}% on its own`}
              {t.withVendor && ' · with vendor'}
            </p>
            {t.items.map((o: any) => (
              <Line key={o.id} label={`${o.name} · ${o.netGrams} g ${o.purity}`} value={rs(o.valuePaise)} />
            ))}
          </div>
        ))}
        <Line label="Value held" value={rs(data.valuePaise)} strong />
      </div>
      <div className="md:col-span-2 flex flex-wrap gap-2 items-center">
        <label className="flex items-center gap-2 min-h-[44px] text-sm text-ink">
          <input type="checkbox" className="h-5 w-5" checked={data.holdsAll} onChange={(e) => change({ holdsAll: e.target.checked })} />
          Signed: ornaments may be held until everything owed, udhari included, is paid
        </label>
        <button
          type="button"
          className={button}
          onClick={() => {
            const pct = window.prompt('This customer’s own lending limit, in % (empty to use the shop limit)', data.customer.ownLimitPct ?? '');
            if (pct === null) return;
            const reason = pct === '' ? '' : window.prompt('Why?', data.customer.ownLimitReason ?? '') ?? '';
            change({ ownLimitPct: pct, reason });
          }}
        >
          {data.customer.ownLimitPct ? `Own limit ${data.customer.ownLimitPct}%` : 'Give their own limit'}
        </button>
      </div>
    </div>
  );
}

function WhatIf({ data }: { data: any }) {
  const [form, setForm] = useState({ grams: '', purity: '916', amount: '', payment: '', rateChange: '', months: '', release: '' });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });
  const num = (v: string) => Number(v) || 0;
  const base: LendingInput = data.input;

  const factor = 1 + num(form.rateChange) / 100;
  const months = Math.max(0, num(form.months));
  const newValue = Math.round(num(form.grams) * (num(form.purity) / 999) * data.goldRatePerGram * 100);
  const input: LendingInput = {
    ...base,
    goldValuePaise: Math.round((base.goldValuePaise + newValue) * factor),
    silverValuePaise: Math.round(base.silverValuePaise * factor),
    girviInterestPaise: base.girviInterestPaise + Math.round(base.monthlyInterestPaise * months),
    freeAdvancePaise: base.freeAdvancePaise + Math.round(num(form.payment) * 100),
  };
  const p = position(input);
  const s = suggestions(input);
  const result = ANSWER[answer(input, []).kind](answer(input, []).amountPaise);
  const amount = Math.round(num(form.amount) * 100);
  const needed = amount > 0 ? extraValueNeeded(input, amount) : 0;
  const ticket = data.tickets.find((t: any) => t.id === form.release);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        <label className="text-xs text-muted">New gold (g)<input className={field} type="number" inputMode="decimal" value={form.grams} onChange={set('grams')} /></label>
        <label className="text-xs text-muted">
          Purity
          <select className={field} value={form.purity} onChange={set('purity')}>
            <option value="999">24K</option>
            <option value="916">22K</option>
            <option value="750">18K</option>
          </select>
        </label>
        <label className="text-xs text-muted">They want (₹)<input className={field} type="number" inputMode="decimal" value={form.amount} onChange={set('amount')} /></label>
        <label className="text-xs text-muted">They pay now (₹)<input className={field} type="number" inputMode="decimal" value={form.payment} onChange={set('payment')} /></label>
        <label className="text-xs text-muted">Rate up or down (%)<input className={field} type="number" inputMode="decimal" value={form.rateChange} onChange={set('rateChange')} placeholder="-10" /></label>
        <label className="text-xs text-muted">Months, nothing paid<input className={field} type="number" inputMode="numeric" value={form.months} onChange={set('months')} /></label>
      </div>
      <p className={`text-sm font-medium ${result.tone}`}>
        {result.symbol} {result.text}
      </p>
      <p className="text-sm text-muted">
        Owed {rs(p.owedPaise)} against {rs(p.valuePaise)} · usual {rs(s.usual)} · careful {rs(s.careful)}
      </p>
      {amount > 0 && (
        <p className="text-sm text-ink">
          {needed === 0
            ? `${rs(amount)} fits inside the limit.`
            : `For ${rs(amount)} they must bring about ${rs(needed)} more of metal (${(needed / 100 / ((data.goldRatePerGram * 916) / 999)).toFixed(2)} g of 22K).`}
        </p>
      )}
      {data.tickets.length > 0 && (
        <label className="block text-xs text-muted">
          They want a ticket’s ornaments back
          <select className={field} value={form.release} onChange={set('release')}>
            <option value="">Choose a ticket</option>
            {data.tickets.map((t: any) => (
              <option key={t.id} value={t.id}>{t.loanNo}</option>
            ))}
          </select>
        </label>
      )}
      {ticket && <p className="text-sm text-ink">They must first pay {rs(mustPayToRelease(input, ticket))} so what stays still covers the rest.</p>}
      <p className="text-xs text-muted">Nothing here is saved.</p>
    </div>
  );
}
