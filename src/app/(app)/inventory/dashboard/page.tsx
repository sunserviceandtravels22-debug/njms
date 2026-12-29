// Implements: FR-INV-05 | Screen: S-20 | Doc: docs/plans/2026-12-29-part5-inventory.md §2
import { redirect } from 'next/navigation';

/** The stock overview is now a tab of the Stock page. */
export default function OldStockOverview() {
  redirect('/inventory#overview');
}
