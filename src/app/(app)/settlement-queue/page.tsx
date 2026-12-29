// Implements: FR-PUR-03 | Screen: S-24 | Doc: docs/plans/2026-12-29-part1-wholesaler-metal-billing-plan.md §9
import { redirect } from 'next/navigation';

/** Rate cuts are now recorded on the wholesaler’s own page. */
export default function OldRateCutQueue() {
  redirect('/wholesalers');
}
