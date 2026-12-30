// Implements: FR-DOC-01 | Component: C-95 | Doc: docs/plans/2026-12-30-part10b-documents-and-counter-steps.md §2
// "Print" from any record: opens that record's saved paper.
'use client';

import React, { useState } from 'react';
import { PaperModal } from './PaperModal';
import type { PaperType } from '@/domain/papers/paper';

export function PaperButton({ type, recordId, children = 'Paper', className }: { type: PaperType; recordId: string; children?: React.ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className ?? 'min-h-[44px] px-3 rounded-xl border border-hairline text-sm text-ink'} onClick={(e) => { e.stopPropagation(); setOpen(true); }}>
        {children}
      </button>
      {open && <PaperModal request={{ type, recordId }} onClose={() => setOpen(false)} />}
    </>
  );
}
