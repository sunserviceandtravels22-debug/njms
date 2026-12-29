'use client';
// Implements: FR-PLT-05 | Component: C-02 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §10
// "History" on a record, for those who may read the activity log.
import { useEffect, useState } from 'react';
import Link from 'next/link';

export function HistoryLink({ recordId }: { recordId: string }) {
  const [allowed, setAllowed] = useState(false);
  useEffect(() => {
    fetch('/api/v1/auth/me', { credentials: 'include' })
      .then((r) => r.json())
      .then((j) => setAllowed(j.user?.role === 'OWNER' || j.user?.role === 'MANAGER'))
      .catch(() => {});
  }, []);
  if (!allowed) return null;
  return (
    <Link href={`/audit-log?record=${encodeURIComponent(recordId)}`} className="inline-flex min-h-[44px] items-center text-sm text-link">
      History
    </Link>
  );
}
