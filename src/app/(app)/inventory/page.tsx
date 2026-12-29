'use client';
// Implements: FR-INV-05, FR-INV-09 | Screen: S-20 | Doc: docs/plans/2026-12-29-part5-inventory.md §2
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ItemsTab } from '@/components/stock/ItemsTab';
import { OverviewTabs } from '@/components/stock/OverviewTabs';

const TABS = [
  ['items', 'Items'],
  ['overview', 'Overview'],
  ['categories', 'Categories'],
  ['ageing', 'Ageing'],
  ['movements', 'Movements'],
  ['count', 'Stock check'],
] as const;
export type StockTab = (typeof TABS)[number][0];

const link = 'min-h-[44px] inline-flex items-center px-4 rounded-2xl border border-hairline text-sm text-ink';

export default function StockPage() {
  const [tab, setTab] = useState<StockTab>('items');
  const [preset, setPreset] = useState<Record<string, string>>({});

  useEffect(() => {
    const wanted = window.location.hash.slice(1) as StockTab;
    if (TABS.some(([key]) => key === wanted)) setTab(wanted);
  }, []);

  const open = (next: StockTab, filters: Record<string, string> = {}) => {
    setPreset(filters);
    setTab(next);
    window.history.replaceState(null, '', `#${next}`);
  };

  return (
    <div className="space-y-4 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-medium text-ink">Stock</h1>
        <div className="flex flex-wrap gap-2">
          <a href="/api/v1/export/excel/inventory" className={link}>Excel</a>
          <Link href="/barcode" className={link}>Tags</Link>
          <Link href="/inventory/bulk-ingestion" className={link}>Add many</Link>
          <Link href="/inventory/new" className="min-h-[44px] inline-flex items-center px-4 rounded-2xl bg-primary text-on-primary text-sm font-medium">
            Add stock
          </Link>
        </div>
      </div>
      <p className="text-xs text-text-muted">
        Goods from a wholesaler are added on <Link href="/wholesalers" className="text-link">their page</Link>, so what you owe is recorded.
      </p>

      <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-hairline">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => open(key)}
            className={`min-h-[44px] shrink-0 px-3 text-sm border-b-2 ${tab === key ? 'border-ink text-ink font-medium' : 'border-transparent text-text-muted'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'items' ? <ItemsTab key={JSON.stringify(preset)} preset={preset} /> : <OverviewTabs tab={tab} open={open} />}
    </div>
  );
}
