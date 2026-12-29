// Implements: FR-SAL-09 | Screen: S-33 | Doc: docs/plans/2026-12-29-part7-sales-history.md §1
import { redirect } from 'next/navigation';

/** The old history screen is now the Sales page. */
export default function OldSalesHistoryPage() {
  redirect('/sales');
}
