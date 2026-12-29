// Implements: FR-CUS-06 | Screen: S-21 | Doc: docs/plans/2026-12-29-part2-customer-list-and-360.md §3.1
// A record opened from the customer page: udhari, money receipt, order, jangad or old metal.
// Bills and girvi open their own full windows.
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { printDocument } from '@/lib/print';
import { useShopInfo } from '@/lib/useShopInfo';

const button = 'min-h-[44px] px-4 rounded-2xl border border-hairline text-sm text-ink inline-flex items-center';
const money = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const date = (d: string) => d.slice(0, 10).split('-').reverse().join('/');

export interface RecordEntry {
  date: string;
  title: string;
  detail: string;
  rupees: number | null;
  href?: string;
  ref: { type: string; id: string };
}

export function RecordPanel({ entry, customerName, onClose }: { entry: RecordEntry; customerName: string; onClose: () => void }) {
  const shop = useShopInfo();
  const [statement, setStatement] = useState<any>(null);
  const [error, setError] = useState('');
  const isUdhari = entry.ref.type === 'udhari';
  const isMoney = entry.ref.type === 'money';
  const received = entry.title.startsWith('Received');

  useEffect(() => {
    if (!isUdhari) return;
    fetch(`/api/v1/credit/${entry.ref.id}/statement`, { credentials: 'include' })
      .then((r) => r.json())
      .then((j) => (j.ok ? setStatement(j.data.statement) : setError(j.error || 'Could not load')))
      .catch(() => setError('No connection'));
  }, [entry.ref.id, isUdhari]);

  const paise = (v: unknown) => Number(v ?? 0) / 100;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={onClose}>
      <aside className="w-full sm:w-[460px] h-full overflow-y-auto bg-canvas p-4 space-y-4" onClick={(e) => e.stopPropagation()} aria-label="Record details">
        <div className="flex items-start justify-between gap-2">
          <h2 className="text-lg font-medium text-ink break-words">{entry.title}</h2>
          <button type="button" className={button} onClick={onClose}>Close</button>
        </div>
        <p className="text-sm text-text-muted">{date(entry.date)} · {entry.detail}</p>
        {entry.rupees !== null && <p className="text-2xl font-medium text-ink tabular-nums">{money(entry.rupees)}</p>}

        {isMoney && (
          <>
            <div data-print-area className="rounded-xl border border-hairline bg-white text-black p-4 text-sm space-y-2">
              <p className="font-bold">{shop.name}</p>
              {shop.phone && <p className="text-xs">{shop.phone}</p>}
              <p className="font-semibold border-b border-black pb-1">{received ? 'Receipt · रसीद' : 'Payment voucher'}</p>
              <p>Date {date(entry.date)}</p>
              <p>{received ? 'Received from' : 'Paid to'} <strong>{customerName}</strong></p>
              <p>Amount <strong>{money(entry.rupees ?? 0)}</strong></p>
              <p>For {entry.detail} · {entry.title.split('· ')[1] ?? ''}</p>
              <p className="pt-8 text-right"><span className="border-t border-black pt-1">Signature</span></p>
            </div>
            <button type="button" className={button} onClick={() => printDocument(`Receipt ${customerName} ${entry.date}`, 'A5')}>Print receipt</button>
          </>
        )}

        {isUdhari && (
          <>
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
            {statement && (
              <>
                <div className="grid grid-cols-3 gap-2 text-sm">
                  {[
                    ['Principal due', paise(statement.outstandingPrincipalPaise)],
                    ['Interest today', paise(statement.accruedInterestPaise)],
                    ['Total', paise(statement.totalOutstandingPayablePaise)],
                  ].map(([label, value]) => (
                    <div key={label as string} className="bg-surface-2 rounded-xl p-2">
                      <span className="block text-xs text-text-muted">{label}</span>
                      <span className="block text-ink tabular-nums break-words">{money(value as number)}</span>
                    </div>
                  ))}
                </div>
                <ul className="divide-y divide-hairline text-xs text-ink">
                  {(statement.periodBreakdown ?? []).map((row: any, i: number) => (
                    <li key={i} className="py-2">
                      <span className="block">{date(row.date)} · {row.eventDescription}</span>
                      <span className="block text-text-muted break-words">{row.formulaText}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <Link href="/credit" className={button}>Take payment or change terms</Link>
          </>
        )}

        {entry.href && <Link href={entry.href} className={button}>Open the full screen</Link>}
      </aside>
    </div>
  );
}
