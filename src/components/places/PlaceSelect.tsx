// Implements: FR-INV-08 | Component: C-27 | Doc: docs/plans/2026-12-30-part10d-stock-places.md §5
// Choosing where stock goes. Leaving it empty puts the piece on the "To place" list.
'use client';

import React, { useEffect, useState } from 'react';

interface Option {
  id: string;
  path: string;
  code: string | null;
}

export function PlaceSelect({ value, onChange, className }: { value: string; onChange: (id: string) => void; className?: string }) {
  const [options, setOptions] = useState<Option[]>([]);

  useEffect(() => {
    fetch('/api/v1/locations', { credentials: 'include' })
      .then((r) => r.json())
      .then((json) => {
        if (json.ok) setOptions(json.data.filter((l: any) => l.purpose !== 'GIRVI' && l.type !== 'VENDOR'));
      })
      .catch(() => undefined);
  }, []);

  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={className ?? 'w-full min-h-[44px] px-3 bg-surface-2 border border-border rounded-xl text-base text-text'} aria-label="Where it is kept">
      <option value="">Place later</option>
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.code ? `${o.code} · ` : ''}
          {o.path}
        </option>
      ))}
    </select>
  );
}
