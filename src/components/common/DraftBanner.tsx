// Implements: FR-PLT-08 | Component: C-14 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §11
// "You started this earlier": continue it or throw it away.
import React from 'react';

export function DraftBanner({ show, at, onContinue, onDiscard }: { show: boolean; at?: number; onContinue: () => void; onDiscard: () => void }) {
  if (!show) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-hairline bg-surface-2 p-3 text-sm text-ink" role="status">
      <span className="flex-1 min-w-[10rem]">You started this{at ? ` on ${new Date(at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}.</span>
      <button type="button" className="min-h-[44px] px-4 rounded-xl bg-ink text-white" onClick={onContinue}>Continue</button>
      <button type="button" className="min-h-[44px] px-4 rounded-xl border border-hairline" onClick={onDiscard}>Discard</button>
    </div>
  );
}
