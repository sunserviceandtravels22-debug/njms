// Implements: FR-PUR-10 | Screen: S-30 | Doc: docs/plans/2026-12-29-part1-wholesaler-metal-billing-plan.md §7
// A piece on the counter that is not in the app yet: add it to stock and put it on the bill.
// A piece from a wholesaler goes onto their account, so the grams owed are recorded.
import React, { useEffect, useRef, useState } from 'react';
import { useDraft } from '@/lib/useDraft';

interface Wholesaler {
  id: string;
  name: string;
}

const EMPTY = {
  source: '', // '' is our own or old stock, otherwise the wholesaler's id
  name: '',
  category: '',
  metal: 'GOLD',
  purityPpt: '916',
  pieces: '1',
  grossGrams: '',
  stoneGrams: '',
  makingPerGram: '',
  huid: '',
  cost: '',
  touchPct: '',
  theirMaking: '',
  rateFixed: false,
};

const input = 'w-full min-h-[44px] px-3 rounded-xl border border-hairline bg-canvas text-base text-ink';
const label = 'block text-xs text-text-muted space-y-1';

export function QuickAddStock({
  open,
  startName,
  goldRate,
  silverRate,
  onClose,
  onAdded,
}: {
  open: boolean;
  startName: string;
  goldRate: number;
  silverRate: number;
  onClose: () => void;
  onAdded: (item: any) => void;
}) {
  const [form, setForm] = useState(EMPTY);
  const [wholesalers, setWholesalers] = useState<Wholesaler[]>([]);
  const [allowed, setAllowed] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const key = useRef('');
  const draft = useDraft('pos-quick-add', 'pos', form);

  useEffect(() => {
    if (!open) return;
    setError('');
    setForm((f) => ({ ...f, name: f.name || startName }));
    fetch('/api/v1/wholesalers', { credentials: 'include' })
      .then(async (r) => {
        setAllowed(r.status !== 403);
        const json = await r.json();
        setWholesalers(json.ok ? json.data : []);
      })
      .catch(() => {});
    // Only when the window is opened
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const set = (patch: Partial<typeof EMPTY>) => setForm((f) => ({ ...f, ...patch }));
  const net = Math.max(0, (Number(form.grossGrams) || 0) - (Number(form.stoneGrams) || 0));
  const owed = (net * (Number(form.touchPct) || 0)) / 100;

  const post = async (url: string, body: unknown) => {
    key.current ||= `qa-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const res = await fetch(url, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key.current },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    key.current = '';
    if (!json.ok) throw new Error(json.error || 'Could not add it.');
    return json.data;
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setError('');
    const metalRate = form.metal === 'GOLD' ? goldRate : silverRate;
    if (form.source && !metalRate) return setError('Set today’s metal rate first.');
    setBusy(true);
    try {
      let item: any;
      if (form.source) {
        const bill = await post(`/api/v1/wholesalers/${form.source}/bills`, {
          goldRate,
          silverRate,
          rateFixed: form.rateFixed,
          lines: [
            {
              name: form.name,
              category: form.category,
              metal: form.metal,
              purityPpt: form.purityPpt,
              pieces: form.pieces,
              grossGrams: form.grossGrams,
              stoneGrams: form.stoneGrams,
              touchPct: form.touchPct,
              makingCharged: form.theirMaking,
              saleMakingPerGram: form.makingPerGram,
              huid: form.huid,
            },
          ],
        });
        const res = await fetch(`/api/v1/inventory/${bill.itemIds[0]}`, { credentials: 'include' });
        const json = await res.json();
        if (!json.ok) throw new Error('It was added to stock. Search for it by name to put it on the bill.');
        item = json.data;
      } else {
        const made = await post('/api/v1/inventory', {
          name: form.name,
          category: form.category || 'Ornaments',
          metal: form.metal,
          purityPpt: form.purityPpt,
          quantity: form.pieces,
          grossWeightGrams: form.grossGrams,
          stoneWeightGrams: form.stoneGrams || 0,
          makingType: 'PER_GRAM',
          makingValueRupees: form.makingPerGram || 0,
          costRupees: form.cost || 0,
          huid: form.huid,
        });
        item = { ...made, stoneWeightGrams: Number(form.stoneGrams) || 0 };
      }
      draft.discardDraft();
      setForm(EMPTY);
      onAdded(item);
      onClose();
    } catch (err: any) {
      setError(err.message || 'No connection. Nothing was added.');
    } finally {
      setBusy(false);
    }
  };

  const text = (title: string, field: keyof typeof EMPTY, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className={label}>
      <span>{title}</span>
      <input className={input} value={String(form[field])} onChange={(e) => set({ [field]: e.target.value })} {...props} />
    </label>
  );
  const number = { type: 'number', min: '0', step: 'any', inputMode: 'decimal' as const };

  return (
    <div className="fixed inset-0 z-[60] bg-black/50 flex items-start justify-center p-3 overflow-y-auto" role="dialog" aria-modal="true" aria-label="Add to stock">
      <form onSubmit={save} className="bg-canvas rounded-2xl w-full max-w-lg p-4 space-y-3 my-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-medium text-ink">Add to stock</h2>
          <button type="button" onClick={onClose} className="min-h-[44px] px-4 rounded-2xl border border-hairline text-sm text-ink">Close</button>
        </div>

        {!allowed ? (
          <p role="alert" className="text-sm text-danger">Only a manager or the owner can add stock.</p>
        ) : (
          <>
            {draft.hasDraft && draft.draftData && !form.grossGrams && (
              <p className="flex flex-wrap items-center gap-2 text-sm text-ink">
                A piece was left half typed.
                <button type="button" className="min-h-[44px] text-link" onClick={() => setForm(draft.draftData!)}>Continue it</button>
                <button type="button" className="min-h-[44px] text-link" onClick={draft.discardDraft}>Discard</button>
              </p>
            )}
            <label className={label}>
              <span>Where is it from?</span>
              <select className={input} value={form.source} onChange={(e) => set({ source: e.target.value })}>
                <option value="">Our own or old stock (nothing new owed)</option>
                {wholesalers.map((w) => (
                  <option key={w.id} value={w.id}>From {w.name} (adds to what you owe)</option>
                ))}
              </select>
            </label>
            {!form.source && wholesalers.length > 0 && (
              <p className="text-xs text-text-muted">Choose this too for pieces already counted in a wholesaler’s starting balance.</p>
            )}
            <div className="grid grid-cols-2 gap-2">
              {text('Name', 'name', { required: true })}
              {text('Category', 'category', { placeholder: 'Ring, Chain…' })}
              <label className={label}>
                <span>Metal</span>
                <select className={input} value={form.metal} onChange={(e) => set({ metal: e.target.value, purityPpt: e.target.value === 'GOLD' ? '916' : '925' })}>
                  <option value="GOLD">Gold</option>
                  <option value="SILVER">Silver</option>
                </select>
              </label>
              {text('Purity (916, 750, 925…)', 'purityPpt', { ...number, max: '1000', required: true })}
              {text('Gross weight (g)', 'grossGrams', { ...number, required: true })}
              {text('Stone weight (g)', 'stoneGrams', number)}
              {text('Pieces', 'pieces', { ...number, min: '1', step: '1' })}
              {text('Making you charge ₹/g', 'makingPerGram', number)}
              {text('HUID', 'huid')}
              {form.source ? (
                <>
                  {text('Their touch %', 'touchPct', { ...number, required: true })}
                  {text('Their making charge ₹', 'theirMaking', number)}
                </>
              ) : (
                text('What it cost you ₹', 'cost', number)
              )}
            </div>
            {form.source ? (
              <>
                <label className="flex items-center gap-2 min-h-[44px] text-sm text-ink">
                  <input type="checkbox" className="h-5 w-5" checked={form.rateFixed} onChange={(e) => set({ rateFixed: e.target.checked })} />
                  Rate is fixed today (not rate-open)
                </label>
                <p className="text-sm text-ink">Adds <strong>{owed.toFixed(3)} g</strong> to what you owe them.</p>
              </>
            ) : (
              <p className="text-xs text-text-muted">Without a cost, profit on this piece shows as “not known”.</p>
            )}
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
            <button disabled={busy} className="w-full min-h-[48px] rounded-2xl bg-primary text-on-primary text-sm font-medium disabled:opacity-50">
              {busy ? 'Adding…' : 'Add to stock and put on bill'}
            </button>
          </>
        )}
      </form>
    </div>
  );
}
