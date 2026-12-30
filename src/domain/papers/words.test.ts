// Implements: FR-DOC-01 | Doc: docs/plans/2026-12-30-part10b-documents-and-counter-steps.md §7
import { describe, expect, it } from 'vitest';
import { rupeesInHindi } from './words';
import { shareOut } from '@/domain/girvi/buyBack';

describe('money in Hindi words', () => {
  it('reads lakhs and odd tens as they are said', () => {
    expect(rupeesInHindi(10_160)).toBe('दस हज़ार एक सौ साठ रुपये मात्र');
    expect(rupeesInHindi(1_25_079)).toBe('एक लाख पच्चीस हज़ार उन्यासी रुपये मात्र');
  });
});

describe('sharing a buy-back price over the loans', () => {
  it('pays interest before principal, one ticket after another', () => {
    const r = shareOut(50_000, [
      { loanId: 'a', principalPaise: 40_000, interestPaise: 4800 },
      { loanId: 'b', principalPaise: 10_000, interestPaise: 1000 },
    ]);
    expect(r.loans[0].short).toEqual({ interestPaise: 0, principalPaise: 0 });
    expect(r.loans[1]).toMatchObject({ fromPrice: { interestPaise: 1000, principalPaise: 4200 }, short: { interestPaise: 0, principalPaise: 5800 } });
    expect([r.excessPaise, r.shortPaise]).toEqual([0, 5800]);
  });
});
