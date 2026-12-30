// Implements: FR-DOC-01 | Screen: S-95 | Doc: docs/plans/2026-12-30-part10b-documents-and-counter-steps.md §2
// Every paper, to find and print again.
'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { PaperModal } from '@/components/papers/PaperModal';
import { dateText, PAPERS } from '@/domain/papers/paper';

const field = 'min-h-[44px] px-3 rounded-xl border border-hairline bg-canvas text-base text-ink';

export default function PapersPage() {
  const [rows, setRows] = useState<any[] | null>(null);
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState({ total: 0, totalPages: 1 });
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    const json = await (await fetch(`/api/v1/papers?search=${encodeURIComponent(search)}&type=${type}&page=${page}`, { credentials: 'include' })).json();
    if (json.ok) {
      setRows(json.data);
      setPages(json.pagination);
    }
  }, [search, type, page]);

  useEffect(() => {
    const timer = setTimeout(() => load().catch(() => setRows([])), 300);
    return () => clearTimeout(timer);
  }, [load]);

  return (
    <div className="max-w-3xl mx-auto space-y-3 pb-24">
      <h1 className="text-xl font-medium text-ink">Papers</h1>
      <div className="flex flex-wrap gap-2">
        <input className={`${field} flex-1 min-w-[12rem]`} value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Number, name or ticket" aria-label="Search papers" />
        <select className={field} value={type} onChange={(e) => { setType(e.target.value); setPage(1); }} aria-label="Kind of paper">
          <option value="">Every kind</option>
          {Object.entries(PAPERS).map(([key, p]) => (
            <option key={key} value={key}>{p.title[1]}</option>
          ))}
        </select>
      </div>
      {!rows ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted">No papers yet. A paper is saved the first time you print it.</p>
      ) : (
        <ul className="rounded-xl border border-hairline divide-y divide-hairline">
          {rows.map((r) => (
            <li key={r.id}>
              <button type="button" className="w-full min-h-[56px] px-3 py-2 flex justify-between gap-3 text-left" onClick={() => setOpen(r.id)}>
                <span className="min-w-0">
                  <span className={`block text-sm text-ink break-words ${r.cancelled ? 'line-through' : ''}`}>{r.number} · {r.title[1]}</span>
                  <span className="block text-xs text-muted">{r.party}</span>
                </span>
                <span className="shrink-0 text-xs text-muted text-right">
                  {dateText(r.date)}
                  {r.prints > 0 && <span className="block">printed {r.prints}×</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {pages.totalPages > 1 && (
        <div className="flex items-center justify-between gap-3">
          <button type="button" className={`${field} disabled:opacity-40`} disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span className="text-sm text-muted">Page {page} of {pages.totalPages}</span>
          <button type="button" className={`${field} disabled:opacity-40`} disabled={page >= pages.totalPages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
      {open && <PaperModal request={{ id: open }} onClose={() => { setOpen(null); load(); }} />}
    </div>
  );
}
