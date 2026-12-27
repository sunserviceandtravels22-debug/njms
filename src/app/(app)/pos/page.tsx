import { redirect } from 'next/navigation';

/**
 * GAP 5 resolution: Unified onto single SAL-01 POS screen at /sales/pos.
 */
export default function LegacyPosRedirectPage() {
  redirect('/sales/pos');
}
