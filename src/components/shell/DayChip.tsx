'use client';
// Implements: FR-HOM-04 | Component: C-02 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §1
// "Day open" or "Day closed" in the header where there is room; phones see it on the dashboard.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const LABEL: Record<string, string> = { NOT_OPENED: 'Day not opened', OPEN: 'Day open', CLOSED: 'Day closed' };

export function DayChip() {
  const pathname = usePathname();
  const [state, setState] = useState('');
  useEffect(() => {
    fetch('/api/v1/day?brief=1', { credentials: 'include' })
      .then((r) => r.json())
      .then((j) => j.ok && setState(j.data.state))
      .catch(() => {});
  }, [pathname]);
  if (!state) return null;
  return (
    <Link href="/daily-close" className="hidden xl:inline-flex min-h-[44px] items-center px-3 rounded-[10px] border border-hairline text-xs text-ink whitespace-nowrap">
      {LABEL[state]}
    </Link>
  );
}
