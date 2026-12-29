// Implements: FR-INV-05 | Screen: S-20 | Doc: docs/plans/2026-12-29-part5-inventory.md §2.2
import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';

const input = 'min-h-[44px] px-3 rounded-xl border border-hairline bg-canvas text-base text-ink';
const money = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
const words = (s: string) => s.toLowerCase().replace(/_/g, ' ');

const STATUSES = [
  ['', 'In hand'],
  ['IN_STOCK', 'In showcase'],
  ['ON_APPROVAL', 'On approval'],
  ['ON_TRAY', 'On tray'],
  ['WITH_KARIGAR', 'With karigar'],
  ['PLEDGED', 'Pledged'],
  ['SOLD', 'Sold'],
  ['ALL', 'Everything'],
] as const;

export function ItemsTab({ preset }: { preset: Record<string, string> }) {
  const [filters, setFilters] = useState<Record<string, string>>({ sort: 'newest', ...preset });
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [view, setView] = useState<'cards' | 'table'>('cards');
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const request = useRef(0);

  useEffect(() => {
    const saved = localStorage.getItem('stock.view');
    setView(saved === 'table' || saved === 'cards' ? saved : window.innerWidth >= 1024 ? 'table' : 'cards');
  }, []);
  const chooseView = (next: 'cards' | 'table') => {
    setView(next);
    localStorage.setItem('stock.view', next);
  };

  const load = useCallback(async () => {
    const mine = ++request.current;
    const q = new URLSearchParams({ limit: '60', page: String(page), search });
    for (const [key, value] of Object.entries(filters)) if (value && !(key === 'status' && value === 'ALL')) q.set(key, value);
    if (!filters.status && !search) q.set('inHand', '1');
    try {
      const res = await fetch(`/api/v1/inventory?${q}`, { credentials: 'include' });
      const json = await res.json();
      if (mine !== request.current) return;
      if (!json.ok) return setError(json.error || 'Could not load the stock.');
      setError('');
      setData(json);
    } catch {
      if (mine === request.current) setError('No connection.');
    }
  }, [filters, page, search]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  const set = (patch: Record<string, string>) => {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(1);
    setSelected(new Set());
  };
  const toggle = (id: string) =>
    setSelected((was) => {
      const next = new Set(was);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const remove = async () => {
    if (!confirm(`Delete ${selected.size} item(s) for good? Items on a bill cannot be deleted.`)) return;
    const res = await fetch('/api/v1/inventory/bulk-delete', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: [...selected] }),
    });
    const json = await res.json();
    if (!json.ok) alert(json.error);
    setSelected(new Set());
    load();
  };

  const items: any[] = data?.data ?? [];
  const totals = data?.totals;
  const pages = data?.pagination?.totalPages ?? 1;

  const select = (key: string, label: string, options: Array<[string, string]>) => (
    <select aria-label={label} className={input} value={filters[key] ?? ''} onChange={(e) => set({ [key]: e.target.value })}>
      {options.map(([value, text]) => (
        <option key={value} value={value}>{text}</option>
      ))}
    </select>
  );

  return (
    <div className="space-y-3">
      <input
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          setPage(1);
        }}
        placeholder="Search tag, name, HUID or SKU, or scan"
        aria-label="Search stock"
        className={`${input} w-full`}
      />
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
        {select('status', 'Place', STATUSES.map(([v, t]) => [v, t]))}
        {select('metal', 'Metal', [['', 'All metals'], ['GOLD', 'Gold'], ['SILVER', 'Silver']])}
        {select('category', 'Category', [['', 'All categories'], ...(data?.facets?.categories ?? []).map((c: string) => [c, c] as [string, string])])}
        {select('purity', 'Purity', [['', 'All purities'], ...(data?.facets?.purities ?? []).map((p: number) => [String(p), String(p)] as [string, string])])}
        {select('missing', 'Missing details', [['', 'Any details'], ['photo', 'No photo'], ['huid', 'No HUID'], ['cost', 'No cost']])}
        {select('sort', 'Sort', [['newest', 'Newest first'], ['oldest', 'Oldest first'], ['weight', 'Heaviest first'], ['tag', 'Tag number']])}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2" role="group" aria-label="View">
          {(['cards', 'table'] as const).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => chooseView(v)} className={`${input} ${view === v ? 'bg-primary text-on-primary border-primary' : ''}`}>
              {v === 'cards' ? 'Photo cards' : 'Table'}
            </button>
          ))}
          {filters.olderThan && (
            <button type="button" className={input} onClick={() => set({ olderThan: '' })}>Over {filters.olderThan} days ✕</button>
          )}
        </div>
        {selected.size > 0 && (
          <button type="button" onClick={remove} className={`${input} text-danger`}>Delete {selected.size}</button>
        )}
      </div>

      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {!data && !error && <p className="text-sm text-text-muted">Loading…</p>}
      {data && items.length === 0 && <p className="py-8 text-center text-sm text-text-muted">No item matches. Clear a filter, or add stock.</p>}

      {view === 'cards' ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
          {items.map((i) => (
            <Link key={i.id} href={`/inventory/${i.id}`} className="rounded-xl border border-hairline p-2 min-w-0">
              {i.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={i.photoUrl} alt="" loading="lazy" className="w-full aspect-square object-cover rounded-lg" />
              ) : (
                <span className="grid place-items-center w-full aspect-square rounded-lg bg-surface-2 text-xs text-text-muted">No photo</span>
              )}
              <span className="block mt-2 text-sm font-medium text-ink break-words">{i.name}</span>
              <span className="block text-xs text-text-muted">{i.tagNo} · {i.purityPpt} · {Number(i.netWeightGrams).toFixed(3)} g</span>
              <span className="block text-xs text-text-muted">{i.quantity > 1 ? `${i.quantity} pcs · ` : ''}{words(i.status)}</span>
            </Link>
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-text-muted border-b border-hairline">
                <th className="p-2"><span className="sr-only">Select</span></th>
                <th className="p-2">Tag</th>
                <th className="p-2">Item</th>
                <th className="p-2">Metal</th>
                <th className="p-2 text-right">Pcs</th>
                <th className="p-2 text-right">Gross g</th>
                <th className="p-2 text-right">Net g</th>
                <th className="p-2">Place</th>
                <th className="p-2 text-right">Cost</th>
              </tr>
            </thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.id} className="border-b border-hairline">
                  <td className="p-2"><input type="checkbox" className="h-5 w-5" checked={selected.has(i.id)} onChange={() => toggle(i.id)} aria-label={`Select ${i.tagNo}`} /></td>
                  <td className="p-2 whitespace-nowrap"><Link href={`/inventory/${i.id}`} className="text-link">{i.tagNo}</Link></td>
                  <td className="p-2">{i.name}<span className="block text-xs text-text-muted">{i.category}</span></td>
                  <td className="p-2 whitespace-nowrap">{words(i.metal)} {i.purityPpt}</td>
                  <td className="p-2 text-right tabular-nums">{i.quantity}</td>
                  <td className="p-2 text-right tabular-nums">{Number(i.grossWeightGrams).toFixed(3)}</td>
                  <td className="p-2 text-right tabular-nums">{Number(i.netWeightGrams).toFixed(3)}</td>
                  <td className="p-2 whitespace-nowrap">{words(i.status)}</td>
                  <td className="p-2 text-right tabular-nums">{i.costRupees === null ? '—' : money(i.costRupees)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pages > 1 && (
        <div className="flex items-center justify-center gap-3">
          <button type="button" className={input} disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span className="text-sm text-text-muted">Page {page} of {pages}</span>
          <button type="button" className={input} disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}

      {totals && (
        <p className="rounded-xl bg-surface-2 p-3 text-sm text-ink">
          All matching: <strong>{totals.pieces} pieces</strong> · {totals.netGrams.toFixed(3)} g net · gold fine {totals.goldFineGrams.toFixed(3)} g · silver fine {totals.silverFineGrams.toFixed(3)} g
          {totals.costRupees !== null && ` · cost ${money(totals.costRupees)}`}
        </p>
      )}
    </div>
  );
}
