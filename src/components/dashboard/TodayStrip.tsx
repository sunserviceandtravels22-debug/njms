'use client';
// Implements: FR-HOM-02 | Screen: S-02 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §10
import React, { useEffect, useState } from 'react';
import Link from 'next/link';

export default function TodayStrip() {
  const [d, setD] = useState<any>(null);
  useEffect(() => {
    fetch('/api/v1/dashboard/today', { credentials: 'include' })
      .then((r) => r.json())
      .then((json) => json.ok && setD(json.data))
      .catch(() => {});
  }, []);
  if (!d) return null;

  const money = (n: number) => `₹${n.toLocaleString('en-IN')}`;
  const figures: Array<[string, string, string]> = [
    ['Cash today', money(d.cashNetRupees), '/cashbook'],
    ['UPI, card, bank', money(d.digitalNetRupees), '/cashbook'],
    ['Sold today', `${d.bills} bills`, '/reports/all#sales-register'],
    ['Gold / silver sold', `${d.goldGrams.toFixed(3)} g / ${d.silverGrams.toFixed(3)} g`, '/reports/all#sales-category'],
    ['GST today', money(d.gstRupees), '/reports/all#gst-summary'],
    ['Udhari given', money(d.udhariGivenRupees), '/reports/all#udhari-ageing'],
    ['Old gold / silver in', `${d.oldGoldGrams.toFixed(3)} g / ${d.oldSilverGrams.toFixed(3)} g`, '/reports/all#old-metal'],
    ['Girvi overdue', String(d.overdueGirvi), '/reports/all#girvi-risk'],
    ['Packets with vendors', String(d.packetsAtVendor), '/repledge'],
    ['Memo due in 3 days', String(d.memoDue), '/memo-in'],
  ];
  const stale = d.backupDaysAgo === null || d.backupDaysAgo >= 1;

  return (
    <section className="space-y-2" aria-label="Today">
      {stale && (
        <Link href="/settings/backup" className="block border border-danger rounded-xl px-3 py-2 text-sm text-danger">
          ⚠ {d.backupDaysAgo === null ? 'No backup has been downloaded yet.' : `Last backup was ${d.backupDaysAgo} day(s) ago.`} Take one now →
        </Link>
      )}
      <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
        {figures.map(([label, value, href]) => (
          <li key={label}>
            <Link href={href} className="block h-full bg-surface-2 rounded-xl p-3">
              <span className="block text-xs text-text-muted">{label}</span>
              <span className="block text-base font-medium text-ink tabular-nums break-words">{value}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
