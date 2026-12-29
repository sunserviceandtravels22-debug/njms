'use client';
// Implements: FR-SET-01 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §12
import { useEffect, useState } from 'react';
import { DEFAULT_RULES, shopRulesFrom, type ShopRules } from '@/domain/settings/shopRules';

/** The owner's saved numbers; the defaults until they load or when offline. */
export function useShopRules(onLoad?: (rules: ShopRules) => void): ShopRules {
  const [rules, setRules] = useState<ShopRules>(DEFAULT_RULES);
  useEffect(() => {
    fetch('/api/v1/settings', { credentials: 'include' })
      .then((r) => r.json())
      .then((json) => {
        if (!json?.settings) return;
        const saved = shopRulesFrom(json.settings);
        setRules(saved);
        onLoad?.(saved);
      })
      .catch(() => {});
    // Read once when the screen opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return rules;
}
