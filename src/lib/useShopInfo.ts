'use client';
// Implements: FR-SET-02 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §11
import { useEffect, useState } from 'react';
import { shopInfoFrom, type ShopInfo } from '@/domain/settings/shopInfo';

export function useShopInfo(): ShopInfo {
  const [info, setInfo] = useState<ShopInfo>(() => shopInfoFrom({}));
  useEffect(() => {
    fetch('/api/v1/settings', { credentials: 'include' })
      .then((r) => r.json())
      .then((json) => json?.settings && setInfo(shopInfoFrom(json.settings)))
      .catch(() => {});
  }, []);
  return info;
}
