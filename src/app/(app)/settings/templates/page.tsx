// Implements: FR-SET-04 | Screen: S-91
// Messages are now a section of Settings.
import { redirect } from 'next/navigation';

export default function TemplatesPage() {
  redirect('/settings?section=messages');
}
