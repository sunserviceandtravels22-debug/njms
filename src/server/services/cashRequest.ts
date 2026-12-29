// Implements: FR-CSH-01
// How the cash routes answer a refusal. "confirm" asks the screen to check with the person.
import { NextResponse } from 'next/server';
import { CashError } from '@/server/services/cashEntries';

export function cashFailure(error: unknown, fallback: string) {
  if (error instanceof CashError) {
    return NextResponse.json({ ok: false, error: error.message, confirm: error.confirm }, { status: error.status });
  }
  const message = error instanceof Error && error.message.startsWith('PERIOD_LOCKED') ? error.message.slice('PERIOD_LOCKED: '.length) : '';
  if (message) return NextResponse.json({ ok: false, error: message }, { status: 400 });
  console.error(fallback, error);
  return NextResponse.json({ ok: false, error: fallback }, { status: 500 });
}
