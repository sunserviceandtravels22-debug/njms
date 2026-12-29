// Implements: FR-GIR-05, FR-GIR-07 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §7
import { describe, expect, it } from 'vitest';
import { calculateGirviAccount, type GirviAdvance } from './girviAccount';
import { calculateGirviInterest, type InterestMode } from './girviInterest';

const d = (n: number) => new Date(2026, 0, 1 + n);
const loan = (mode: InterestMode = 'SIMPLE'): GirviAdvance => ({
  id: 't1',
  seqNo: 1,
  kind: 'ORIGINAL',
  date: d(0),
  amountPaise: 5_000_000n, // ₹50,000
  ratePerMonthPct: 2,
  interestMode: mode,
});

describe('calculateGirviAccount', () => {
  it('charges the reduced principal only from the payment date (owner test case)', () => {
    const r = calculateGirviAccount({
      advances: [loan()],
      receipts: [{ date: d(89), principalPaise: 700_000n, interestPaise: 300_000n }],
      asOfDate: d(179),
    });
    expect(r.principalOpenPaise).toBe(4_300_000n);
    expect(r.interestDuePaise).toBe(258_000n);
    expect(r.totalPayablePaise).toBe(4_558_000n);
  });

  it.each(['SIMPLE', 'COMPOUND_HALF_YEARLY', 'COMPOUND_YEARLY', 'COMPOUND_MONTHLY'] as const)(
    'matches the existing engine when nothing has been paid (%s)',
    (mode) => {
      for (const n of [0, 44, 200, 400, 800]) {
        const old = calculateGirviInterest({ principalPaise: 5_000_000n, ratePerMonthPct: 2, pledgeDate: d(0), asOfDate: d(n), interestMode: mode });
        const now = calculateGirviAccount({ advances: [loan(mode)], receipts: [], asOfDate: d(n) });
        expect(now.interestDuePaise).toBe(old.suggestedInterestPaise);
      }
    },
  );

  it('keeps unpaid interest due after a short payment', () => {
    const r = calculateGirviAccount({
      advances: [loan()],
      receipts: [{ date: d(89), principalPaise: 0n, interestPaise: 100_000n }],
      asOfDate: d(89),
    });
    expect(r.interestDuePaise).toBe(200_000n);
  });

  it('charges the minimum month once, not again after a payment in the first month', () => {
    const r = calculateGirviAccount({
      advances: [loan()],
      receipts: [{ date: d(5), principalPaise: 0n, interestPaise: 100_000n }],
      asOfDate: d(29),
    });
    expect(r.interestDuePaise).toBe(0n);
  });

  it('starts a top-up from its own date', () => {
    const r = calculateGirviAccount({
      advances: [loan(), { ...loan(), id: 't2', seqNo: 2, kind: 'TOPUP', date: d(90), amountPaise: 1_000_000n }],
      receipts: [],
      asOfDate: d(179),
    });
    expect(r.interestDuePaise).toBe(600_000n + 60_000n);
  });

  it('reports interest taken beyond the due amount', () => {
    const r = calculateGirviAccount({
      advances: [loan()],
      receipts: [{ date: d(29), principalPaise: 0n, interestPaise: 150_000n }],
      asOfDate: d(29),
    });
    expect(r.interestDuePaise).toBe(0n);
    expect(r.extraReceivedPaise).toBe(50_000n);
  });
});
