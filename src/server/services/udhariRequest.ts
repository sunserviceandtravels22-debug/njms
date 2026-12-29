// Implements: FR-CRD-04 | Doc: docs/plans/2026-12-29-part8-udhari-khata.md §9
// Shared by the udhari routes: reading money from a request and answering errors.
import { NextResponse } from 'next/server';
import { shopRulesFrom } from '@/domain/settings/shopRules';
import { db } from '@/server/db';
import { UdhariError } from '@/server/services/udhariPayments';

/** Rupees typed on a screen, as paise. Empty means not given. */
export function paiseFrom(value: unknown): bigint | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const n = Number(value);
  if (!Number.isFinite(n) || Math.abs(n) > 1e12) throw new UdhariError('Enter a valid amount');
  return BigInt(Math.round(n * 100));
}

export async function roundOffPaise() {
  const row = await db.setting.findUnique({ where: { key: 'shop.rules' } });
  return BigInt(Math.round(shopRulesFrom({ 'shop.rules': row?.value }).udhariRoundOffRupees * 100));
}

export function udhariFailure(error: unknown, fallback: string) {
  if (error instanceof UdhariError) return NextResponse.json({ ok: false, error: error.message }, { status: error.status });
  console.error(fallback, error);
  return NextResponse.json({ ok: false, error: fallback }, { status: 500 });
}
