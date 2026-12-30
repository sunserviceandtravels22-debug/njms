// Implements: FR-DOC-01 | Component: C-95 | Doc: docs/plans/2026-12-30-part10b-documents-and-counter-steps.md §2
// Print, send or close: what comes up after money or goods have moved.
'use client';

import React, { useEffect, useState } from 'react';
import { PaperSheet } from './PaperSheet';
import { printDocument, type PaperSize } from '@/lib/print';
import { useShopInfo } from '@/lib/useShopInfo';
import { dateText, type PaperDoc, type PaperType } from '@/domain/papers/paper';
import { L, say, type Language } from '@/domain/papers/words';

export interface PaperRequest {
  type?: PaperType;
  recordId?: string;
  id?: string;
}

interface Loaded {
  id: string;
  prints: number;
  cancelled: boolean;
  doc: PaperDoc;
  language: Language;
  phone: string | null;
}

export function PaperModal({ request, onClose }: { request: PaperRequest; onClose: () => void }) {
  const shop = useShopInfo();
  const [paper, setPaper] = useState<Loaded | null>(null);
  const [error, setError] = useState('');
  const [language, setLanguage] = useState<Language>('BOTH');
  const [copies, setCopies] = useState<'BOTH' | 'CUSTOMER' | 'SHOP'>('BOTH');
  const [size, setSize] = useState<PaperSize>('A5');

  useEffect(() => {
    fetch('/api/v1/papers', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request) })
      .then((r) => r.json())
      .then((json) => {
        if (!json.ok) return setError(json.error);
        setPaper(json.data);
        setLanguage(json.data.language);
      })
      .catch(() => setError('No connection'));
  }, [request.id, request.type, request.recordId]);

  const print = async () => {
    if (!paper) return;
    printDocument(`${paper.doc.title[1]} ${paper.doc.number}`, size);
    await fetch(`/api/v1/papers/${paper.id}`, { method: 'PATCH', credentials: 'include' }).catch(() => undefined);
    setPaper({ ...paper, prints: paper.prints + 1 });
  };

  // The customer's own facts only: nothing from the office box is ever sent
  const message = paper
    ? [
        `${shop.name}: ${say(paper.doc.title, language)} ${paper.doc.number}, ${dateText(paper.doc.date)}`,
        ...[...paper.doc.customer.facts, ...paper.doc.customer.totals].map(([k, v]) => `${say(L[k], language)}: ${v}`),
      ].join('\n')
    : '';
  const digits = paper?.phone?.replace(/\D/g, '').slice(-10);
  const button = 'min-h-[44px] px-4 rounded-xl border border-hairline text-sm text-ink';

  return (
    <div className="fixed inset-0 z-[60] bg-black/60 flex items-end sm:items-center justify-center sm:p-4" onClick={onClose}>
      <div className="bg-canvas w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl p-3 space-y-3" onClick={(e) => e.stopPropagation()}>
        {error && <p className="text-sm text-danger">{error}</p>}
        {!paper ? (
          !error && <p className="text-sm text-muted">Preparing the paper…</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              <select className={button} value={language} onChange={(e) => setLanguage(e.target.value as Language)} aria-label="Language">
                <option value="BOTH">हिन्दी + English</option>
                <option value="HI">हिन्दी</option>
                <option value="EN">English</option>
              </select>
              <select className={button} value={copies} onChange={(e) => setCopies(e.target.value as typeof copies)} aria-label="Copies">
                <option value="BOTH">Both copies</option>
                <option value="CUSTOMER">Customer copy</option>
                <option value="SHOP">Shop copy</option>
              </select>
              <select className={button} value={size} onChange={(e) => setSize(e.target.value as PaperSize)} aria-label="Paper size">
                <option value="A5">A5</option>
                <option value="A4">A4</option>
                <option value="THERMAL">80 mm roll</option>
              </select>
            </div>
            <div data-print-area className="space-y-4">
              {(copies === 'BOTH' ? [false, true] : [copies === 'SHOP']).map((office) => (
                <PaperSheet key={String(office)} doc={paper.doc} language={language} shop={shop} office={office} duplicate={paper.prints > 0} cancelled={paper.cancelled} />
              ))}
            </div>
            <div className="sticky bottom-0 bg-canvas pt-2 flex gap-2 pb-[env(safe-area-inset-bottom)]">
              <button type="button" className="flex-1 min-h-[44px] rounded-xl bg-ink text-white text-sm" onClick={print}>Print</button>
              {digits?.length === 10 && (
                <a className={`${button} inline-flex items-center`} href={`https://wa.me/91${digits}?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">
                  WhatsApp
                </a>
              )}
              <button type="button" className={button} onClick={onClose}>Done</button>
            </div>
          </>
        )}
        {error && <button type="button" className={button} onClick={onClose}>Close</button>}
      </div>
    </div>
  );
}
