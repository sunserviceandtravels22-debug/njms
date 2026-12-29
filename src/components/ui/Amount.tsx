// Implements: NFR-RSP | Component: C-02 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §6
// A sum of money for a narrow card: a crore or more is shortened, with the exact figure
// under it. A figure is never broken in the middle.
import React from 'react';
import { shortRupees, fullRupees } from '@/domain/money';

export function Amount({ paise }: { paise: string | number | bigint }) {
  const short = shortRupees(paise);
  return (
    <>
      <span className="block whitespace-nowrap">{short ?? fullRupees(paise)}</span>
      {short && <span className="block text-[11px] font-normal text-muted break-all">{fullRupees(paise)}</span>}
    </>
  );
}
