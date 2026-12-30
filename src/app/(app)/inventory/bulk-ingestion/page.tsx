'use client';
// Implements: FR-INV-02 | Screen: S-22 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §7
// Add many pieces: say the shared details once, then enter each piece by its weight.
import { PlaceSelect } from '@/components/places/PlaceSelect';
import React, { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { DraftBanner } from '@/components/ui/DraftBanner';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { useDraft } from '@/lib/useDraft';
import { checkPiece, parsePasted, repeatedHuids, SOURCES, type PieceDraft } from '@/domain/inventory/intake';

const field = 'w-full min-h-[48px] px-3 rounded-xl border border-hairline bg-canvas text-base text-ink';
const button = 'min-h-[44px] px-4 rounded-xl border border-hairline text-sm text-ink disabled:opacity-50';
const label = 'block text-xs text-muted space-y-1';

const CATEGORIES = ['Ring', 'Chain', 'Necklace', 'Earrings', 'Bangle', 'Pendant', 'Nose pin', 'Kada', 'Payal', 'Bichiya', 'Coin'];
const PURITIES: Record<'GOLD' | 'SILVER', number[]> = { GOLD: [999, 958, 916, 875, 750, 585], SILVER: [999, 925, 800, 700] };

interface Shared {
  source: string;
  mode: string;
  category: string;
  metal: 'GOLD' | 'SILVER';
  purityPpt: number;
  makingType: 'PER_GRAM' | 'PERCENT' | 'FLAT';
  makingRupees: string;
}
type Row = Partial<PieceDraft> & { key: string };

const BLANK: Shared = { source: '', mode: 'CASH', category: '', metal: 'GOLD', purityPpt: 916, makingType: 'PER_GRAM', makingRupees: '' };
const emptyPiece = { name: '', grossGrams: '', stoneGrams: '', huid: '', costRupees: '', quantity: '' };

export default function AddManyPage() {
  const [shared, setShared] = useState<Shared>(BLANK);
  const [placeId, setPlaceId] = useState('');
  const [piece, setPiece] = useState(emptyPiece);
  const [rows, setRows] = useState<Row[]>([]);
  const [errors, setErrors] = useState<Record<number, string>>({});
  const [formError, setFormError] = useState('');
  const [message, setMessage] = useState('');
  const [pasted, setPasted] = useState('');
  const [batch, setBatch] = useState<{ id: string; count: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const key = useRef('');
  const weight = useRef<HTMLInputElement>(null);

  const draftData = useMemo(() => ({ shared, rows }), [shared, rows]);
  const draft = useDraft('stock-add-many', 'main', draftData);

  /** A row carries the shared details as they were when it was entered. */
  const full = (p: typeof emptyPiece): Row => ({
    key: crypto.randomUUID(),
    category: shared.category,
    metal: shared.metal,
    purityPpt: shared.purityPpt,
    makingType: shared.makingType,
    makingRupees: shared.makingRupees,
    ...p,
  });

  const addPiece = (e: React.FormEvent) => {
    e.preventDefault();
    const row = full(piece);
    const result = checkPiece(row as PieceDraft);
    if ('error' in result) return setFormError(result.error);
    if (repeatedHuids([...rows, row]).length) return setFormError('This HUID is already in the list');
    setFormError('');
    setRows((r) => [...r, row]);
    setPiece({ ...emptyPiece, name: piece.name });
    weight.current?.focus();
  };

  const addPasted = () => {
    const parsed = parsePasted(pasted);
    if (!parsed.length) return setFormError('Nothing to add from what was pasted');
    setRows((r) => [
      ...r,
      ...parsed.map((p) => ({ ...full(emptyPiece), ...Object.fromEntries(Object.entries(p).filter(([, v]) => v !== '')) }) as Row),
    ]);
    setPasted('');
    setFormError('');
    setErrors({});
  };

  const edit = (i: number) => {
    const r = rows[i];
    setPiece({
      name: String(r.name ?? ''),
      grossGrams: String(r.grossGrams ?? ''),
      stoneGrams: String(r.stoneGrams ?? ''),
      huid: String(r.huid ?? ''),
      costRupees: String(r.costRupees ?? ''),
      quantity: String(r.quantity ?? ''),
    });
    remove(i);
    weight.current?.focus();
  };
  const remove = (i: number) => {
    setRows((r) => r.filter((_, n) => n !== i));
    setErrors({});
  };

  const save = async () => {
    setSaving(true);
    setMessage('');
    setFormError('');
    key.current ||= crypto.randomUUID();
    try {
      const res = await fetch('/api/v1/inventory/bulk-ingestion', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key.current },
        body: JSON.stringify({ source: shared.source, mode: shared.mode, items: rows, placeId: placeId || null }),
      });
      const json = await res.json();
      if (!json.ok) {
        setErrors(Object.fromEntries((json.rowErrors ?? []).map((e: { row: number; error: string }) => [e.row, e.error])));
        return setFormError(json.error || 'Could not add the stock');
      }
      key.current = '';
      setBatch({ id: json.data.batchId, count: json.data.count });
      setMessage(json.message);
      setRows([]);
      setErrors({});
      await draft.discardDraft();
    } catch {
      setFormError('No connection. Nothing was added; your list is kept.');
    } finally {
      setSaving(false);
    }
  };

  const undo = async () => {
    if (!batch) return;
    const res = await fetch('/api/v1/inventory/bulk-ingestion/undo', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ batchId: batch.id }),
    });
    const json = await res.json();
    setMessage(json.ok ? json.message : json.error);
    if (json.ok) setBatch(null);
  };

  const gross = rows.reduce((n, r) => n + (Number(r.grossGrams) || 0), 0);
  const cost = rows.reduce((n, r) => n + (Number(r.costRupees) || 0), 0);
  const noCost = rows.filter((r) => !Number(r.costRupees)).length;
  const ready = Boolean(shared.source && shared.category);
  const set = <K extends keyof Shared>(k: K, v: Shared[K]) => setShared((s) => ({ ...s, [k]: v }));

  return (
    <div className="space-y-4 pb-36 max-w-2xl mx-auto">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-medium text-ink">Add many</h1>
        <Link href="/inventory" className={`${button} inline-flex items-center`}>Stock</Link>
      </div>

      {draft.hasDraft && !rows.length && (draft.draftData?.rows?.length ?? 0) > 0 && (
        <DraftBanner
          timestamp={draft.draftTimestamp}
          onResume={() => {
            setShared(draft.draftData!.shared);
            setRows(draft.draftData!.rows);
          }}
          onDiscard={draft.discardDraft}
        />
      )}

      {message && (
        <div role="status" className="rounded-xl border border-hairline bg-surface-2 p-3 text-sm text-ink space-y-2">
          <p>{message}</p>
          {batch && (
            <div className="flex flex-wrap gap-2">
              <Link href="/barcode" className={`${button} inline-flex items-center`}>Print tags</Link>
              <button type="button" className={`${button} text-danger`} onClick={undo}>Take this batch back</button>
            </div>
          )}
        </div>
      )}

      <section className="rounded-xl border border-hairline p-3 space-y-3">
        <h2 className="text-base font-medium text-ink">1. Same for all</h2>
        <label className={label}>
          <span>Where did it come from?</span>
          <select value={shared.source} onChange={(e) => set('source', e.target.value)} className={field}>
            <option value="">Choose</option>
            {SOURCES.map((s) => (
              <option key={s.key} value={s.key}>{s.label}</option>
            ))}
          </select>
        </label>
        <label className={label}>
          <span>Kept in</span>
          <PlaceSelect value={placeId} onChange={setPlaceId} className={field} />
        </label>
        <p className="text-xs text-muted">
          Goods from a wholesaler or on memo are entered under <Link href="/wholesalers" className="text-link">Wholesalers</Link>, so their account is updated.
        </p>
        {shared.source === 'PAID' && (
          <label className={label}>
            <span>Paid by</span>
            <select value={shared.mode} onChange={(e) => set('mode', e.target.value)} className={field}>
              <option value="CASH">Cash</option>
              <option value="UPI">UPI</option>
              <option value="BANK">Bank</option>
            </select>
          </label>
        )}
        <div className="grid grid-cols-2 gap-2">
          <label className={label}>
            <span>Metal</span>
            <select
              value={shared.metal}
              onChange={(e) => {
                const metal = e.target.value as 'GOLD' | 'SILVER';
                setShared((s) => ({ ...s, metal, purityPpt: metal === 'GOLD' ? 916 : 925 }));
              }}
              className={field}
            >
              <option value="GOLD">Gold</option>
              <option value="SILVER">Silver</option>
            </select>
          </label>
          <label className={label}>
            <span>Purity</span>
            <select value={shared.purityPpt} onChange={(e) => set('purityPpt', Number(e.target.value))} className={field}>
              {PURITIES[shared.metal].map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </label>
        </div>
        <label className={label}>
          <span>Category</span>
          <input list="add-many-categories" value={shared.category} onChange={(e) => set('category', e.target.value)} className={field} />
          <datalist id="add-many-categories">
            {CATEGORIES.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className={label}>
            <span>Making charged as</span>
            <select value={shared.makingType} onChange={(e) => set('makingType', e.target.value as Shared['makingType'])} className={field}>
              <option value="PER_GRAM">₹ a gram</option>
              <option value="PERCENT">% of metal</option>
              <option value="FLAT">₹ a piece</option>
            </select>
          </label>
          <label className={label}>
            <span>Making</span>
            <input inputMode="decimal" value={shared.makingRupees} onChange={(e) => set('makingRupees', e.target.value)} className={field} />
          </label>
        </div>
      </section>

      <form onSubmit={addPiece} className="rounded-xl border border-hairline p-3 space-y-3">
        <h2 className="text-base font-medium text-ink">2. Piece {rows.length + 1}</h2>
        {!ready && <p className="text-xs text-danger">Choose where it came from and the category first.</p>}
        <div className="grid grid-cols-2 gap-2">
          <label className={label}>
            <span>Gross weight (g)</span>
            <input ref={weight} inputMode="decimal" enterKeyHint="done" value={piece.grossGrams} onChange={(e) => setPiece({ ...piece, grossGrams: e.target.value })} className={field} />
          </label>
          <label className={label}>
            <span>Stone weight (g)</span>
            <input inputMode="decimal" value={piece.stoneGrams} onChange={(e) => setPiece({ ...piece, stoneGrams: e.target.value })} className={field} />
          </label>
          <label className={label}>
            <span>HUID</span>
            <input value={piece.huid} maxLength={6} autoCapitalize="characters" onChange={(e) => setPiece({ ...piece, huid: e.target.value.toUpperCase() })} className={field} />
          </label>
          <label className={label}>
            <span>Pieces</span>
            <input inputMode="numeric" placeholder="1" value={piece.quantity} onChange={(e) => setPiece({ ...piece, quantity: e.target.value })} className={field} />
          </label>
        </div>
        <label className={label}>
          <span>Cost of this line (needed to know profit)</span>
          <MoneyInput value={piece.costRupees} onValue={(v) => setPiece({ ...piece, costRupees: v })} aria-label="Cost of this line" />
        </label>
        <label className={label}>
          <span>Name (optional)</span>
          <input value={piece.name} onChange={(e) => setPiece({ ...piece, name: e.target.value })} placeholder={shared.category} className={field} />
        </label>
        <button type="submit" disabled={!ready} className="w-full min-h-[52px] rounded-2xl bg-ink text-canvas font-medium disabled:opacity-50">
          Add to list
        </button>
      </form>

      <details className="rounded-xl border border-hairline p-3">
        <summary className="min-h-[44px] flex items-center cursor-pointer text-sm text-ink">Paste from a spreadsheet</summary>
        <p className="text-xs text-muted mb-2">
          Copy the rows with their headings (Name, Gross, Stone, HUID, Cost, Pieces). The details above apply to every row.
        </p>
        <textarea value={pasted} onChange={(e) => setPasted(e.target.value)} rows={4} aria-label="Pasted rows" className={`${field} py-2`} />
        <button type="button" disabled={!ready || !pasted.trim()} onClick={addPasted} className={`${button} mt-2`}>Add the rows</button>
      </details>

      {formError && <p role="alert" className="text-sm text-danger">{formError}</p>}

      {rows.length > 0 && (
        <ul className="divide-y divide-hairline border-y border-hairline">
          {rows.map((r, i) => (
            <li key={r.key} className="py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0">
                  <span className="block text-sm text-ink truncate">
                    {i + 1}. {r.name || r.category} · {r.grossGrams} g
                  </span>
                  <span className="block text-xs text-muted truncate">
                    {r.metal === 'SILVER' ? 'Silver' : 'Gold'} {r.purityPpt}
                    {r.quantity ? ` · ${r.quantity} pcs` : ''}
                    {r.huid ? ` · ${r.huid}` : ''}
                    {Number(r.costRupees) ? ` · cost ₹${Number(r.costRupees).toLocaleString('en-IN')}` : ' · no cost'}
                  </span>
                </span>
                <span className="flex gap-1 shrink-0">
                  <button type="button" className={button} onClick={() => edit(i)}>Edit</button>
                  <button type="button" className={`${button} text-danger`} onClick={() => remove(i)} aria-label={`Remove row ${i + 1}`}>✕</button>
                </span>
              </div>
              {errors[i] && <p className="text-xs text-danger">{errors[i]}</p>}
            </li>
          ))}
        </ul>
      )}

      {rows.length > 0 && (
        <div className="fixed inset-x-0 bottom-16 lg:bottom-0 lg:left-64 z-30 bg-canvas border-t border-hairline p-3">
          <div className="max-w-2xl mx-auto space-y-1">
            <p className="text-xs text-muted tabular-nums">
              {rows.length} rows · {gross.toFixed(3)} g{cost ? ` · cost ₹${cost.toLocaleString('en-IN')}` : ''}
              {noCost ? ` · ${noCost} without cost` : ''}
            </p>
            <button type="button" disabled={saving || !shared.source} onClick={save} className="w-full min-h-[52px] rounded-2xl bg-primary text-on-primary font-medium disabled:opacity-50">
              {saving ? 'Adding…' : `Add ${rows.length} to stock`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
