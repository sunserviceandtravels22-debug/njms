'use client';
// Implements: FR-GIR-09 | Doc: docs/plans/2026-12-29-part3-bills-receipts-khata-calculations.md §2.2
import { useEffect, useState } from 'react';
import { brandingFrom, DEFAULT_BRANDING, type Branding } from '@/domain/settings/branding';

export function useBranding(): Branding {
  const [branding, setBranding] = useState<Branding>(DEFAULT_BRANDING);
  useEffect(() => {
    fetch('/api/v1/settings', { credentials: 'include' })
      .then((r) => r.json())
      .then((json) => json?.settings && setBranding(brandingFrom(json.settings)))
      .catch(() => {});
  }, []);
  return branding;
}
