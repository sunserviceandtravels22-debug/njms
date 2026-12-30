// Implements: FR-HOM-05 | Screen: S-05 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §10.2
// Stuck work is the same list, showing what is past its time with nobody on it.
import { redirect } from 'next/navigation';

export default function StuckWorkPage() {
  redirect('/alerts?view=stuck');
}
