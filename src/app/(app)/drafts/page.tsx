// Implements: FR-PLT-08 | Screen: S-04 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §11
// Unfinished forms, in plain words, with Continue.
'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { localDb, draftOwner, ownKey } from '@/lib/drafts';
import { DRAFT_DAYS, kindOfDraft } from '@/domain/drafts';

interface Row {
  formType: string;
  formKey: string;
  payload: string;
  updatedAt: number;
}

const ago = (at: number) => {
  const minutes = Math.round((Date.now() - at) / 60_000);
  if (minutes < 60) return `${Math.max(1, minutes)} min ago`;
  return minutes < 1440 ? `${Math.round(minutes / 60)} h ago` : `${Math.round(minutes / 1440)} day(s) ago`;
};

const summaryOf = (row: Row) => {
  try {
    return kindOfDraft(row.formType).summary(JSON.parse(row.payload));
  } catch {
    return '';
  }
};

export default function DraftsPage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [gone, setGone] = useState<Row | null>(null);

  const load = useCallback(async () => {
    const all = new Map<string, Row>();
    const mine = `${draftOwner()}:`;
    const local = await localDb.drafts.toArray().catch(() => []);
    for (const d of local) {
      if (d.updatedAt < Date.now() - DRAFT_DAYS * 86_400_000) {
        await localDb.drafts.delete(d.id!);
        continue;
      }
      if (d.formKey.startsWith(mine)) all.set(`${d.formType}|${d.formKey.slice(mine.length)}`, { ...d, formKey: d.formKey.slice(mine.length) });
    }
    try {
      const json = await (await fetch('/api/v1/drafts', { credentials: 'include' })).json();
      for (const d of json.ok ? (json.data as Row[]) : []) {
        const key = `${d.formType}|${d.formKey}`;
        if (!all.has(key) || all.get(key)!.updatedAt < d.updatedAt) all.set(key, d);
      }
    } catch {
      // offline: show this device's drafts
    }
    // Yesterday's drawer count is no use today
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    setRows([...all.values()].filter((r) => r.formType !== 'day-count' || r.payload.includes(today)).sort((a, b) => b.updatedAt - a.updatedAt));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const discard = async (row: Row) => {
    await localDb.drafts.where({ formType: row.formType, formKey: ownKey(row.formKey) }).delete().catch(() => undefined);
    await fetch(`/api/v1/drafts?formType=${row.formType}&formKey=${encodeURIComponent(row.formKey)}`, { method: 'DELETE', credentials: 'include' }).catch(() => undefined);
    setGone(row);
    load();
  };

  const undo = async () => {
    if (!gone) return;
    await localDb.drafts.add({ formType: gone.formType, formKey: ownKey(gone.formKey), payload: gone.payload, updatedAt: gone.updatedAt }).catch(() => undefined);
    await fetch('/api/v1/drafts', { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(gone) }).catch(() => undefined);
    setGone(null);
    load();
  };

  return (
    <div className="max-w-2xl mx-auto space-y-3 pb-24">
      <h1 className="text-xl font-medium text-ink">Unfinished forms</h1>
      {gone && (
        <p className="flex items-center justify-between gap-2 rounded-xl border border-hairline p-2 text-sm text-ink">
          Discarded.
          <button type="button" className="min-h-[44px] px-4 text-link" onClick={undo}>Undo</button>
        </p>
      )}
      {!rows ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted">Nothing is half done. Long forms keep themselves as you type, for {DRAFT_DAYS} days.</p>
      ) : (
        <ul className="rounded-xl border border-hairline divide-y divide-hairline">
          {rows.map((r) => (
            <li key={`${r.formType}|${r.formKey}`} className="p-3 flex flex-wrap items-center justify-between gap-2">
              <span className="min-w-0">
                <span className="block text-sm text-ink break-words">{[kindOfDraft(r.formType).label, summaryOf(r)].filter(Boolean).join(' · ')}</span>
                <span className="block text-xs text-muted">{ago(r.updatedAt)}</span>
              </span>
              <span className="flex gap-2">
                <Link href={kindOfDraft(r.formType).href} className="min-h-[44px] inline-flex items-center px-4 rounded-xl bg-ink text-white text-sm">Continue</Link>
                <button type="button" className="min-h-[44px] px-4 rounded-xl border border-hairline text-sm text-danger" onClick={() => discard(r)}>Discard</button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
