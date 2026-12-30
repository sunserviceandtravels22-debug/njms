// Implements: FR-CUS-09 | Component: C-25 | Doc: docs/plans/2026-12-30-part10c-customer-360-lending-room.md §6
// One line of the same answer, wherever money is about to be lent or goods given on udhari.
'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';

const rs = (paise: number) => `₹${Math.round(paise / 100).toLocaleString('en-IN')}`;

export function RoomNote({
  customerId,
  newGoldValuePaise = 0,
  newSilverValuePaise = 0,
  lendingPaise = 0,
}: {
  customerId: string | null | undefined;
  newGoldValuePaise?: number;
  newSilverValuePaise?: number;
  /** What is about to be lent or put on udhari */
  lendingPaise?: number;
}) {
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    setData(null);
    if (!customerId) return;
    const timer = setTimeout(() => {
      fetch(`/api/v1/customers/${customerId}/position?newGold=${newGoldValuePaise}&newSilver=${newSilverValuePaise}`, { credentials: 'include' })
        .then((r) => r.json())
        .then((json) => json.ok && setData(json.data))
        .catch(() => undefined);
    }, 300);
    return () => clearTimeout(timer);
  }, [customerId, newGoldValuePaise, newSilverValuePaise]);

  if (!data) return null;
  const room = data.limited ? null : data.roomPaise - lendingPaise;
  const nothingHeld = !data.limited && data.valuePaise === 0;

  return (
    <p className={`rounded-xl border border-hairline p-3 text-sm ${room !== null && room < 0 ? 'text-danger' : 'text-ink'}`} role="status">
      Owes {rs(data.owedPaise)} now.{' '}
      {data.limited
        ? ''
        : nothingHeld
          ? lendingPaise > 0 || data.owedPaise > 0
            ? 'No metal held: this is unsecured.'
            : ''
          : room! < 0
            ? `▲ ${lendingPaise > 0 ? 'This goes' : 'Already'} over the limit by ${rs(-room!)}.`
            : `✓ Room ${rs(room!)}${lendingPaise > 0 ? ' after this' : ''}.`}{' '}
      {data.blockers[0] && <span className="text-muted">{data.blockers[0]}. </span>}
      <Link href={`/customers/${data.customer.id}`} className="text-link">
        Details
      </Link>
    </p>
  );
}
