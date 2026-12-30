// Implements: FR-CUS-09 | Doc: docs/plans/2026-12-30-part10c-customer-360-lending-room.md §2
// The worked example of the plan.
import { describe, expect, it } from 'vitest';
import { answer, extraValueNeeded, mustPayToRelease, position, suggestions, type LendingInput } from './position';

const rs = (n: number) => n * 100;
const example: LendingInput = {
  goldValuePaise: rs(120_000),
  silverValuePaise: 0,
  goldLimitPct: 65,
  silverLimitPct: 65,
  girviPrincipalPaise: rs(50_000),
  girviInterestPaise: rs(8000),
  udhariPaise: rs(5000),
  shortfallPaise: 0,
  freeAdvancePaise: 0,
  surplusOwedPaise: 0,
  monthlyInterestPaise: rs(925),
  newRatePct: 2,
};

describe('lending position', () => {
  it('counts girvi and udhari against the metal', () => {
    const p = position(example);
    expect([p.valuePaise, p.owedPaise, p.coverPct, p.roomPaise]).toEqual([rs(120_000), rs(63_000), 52.5, rs(15_000)]);
  });

  it('suggests less the longer it must stay inside the limit', () => {
    expect(suggestions(example)).toEqual({ most: rs(15_000), usual: rs(11_500), careful: rs(8400) });
  });

  it('says what more must be brought, and what must be paid to take a ticket back', () => {
    expect(Math.round(extraValueNeeded(example, rs(30_000)) / 100)).toBe(23_077);
    expect(mustPayToRelease(example, { goldValuePaise: rs(100_000), silverValuePaise: 0 })).toBe(rs(50_000));
  });

  it('gives one of four plain answers', () => {
    expect(answer(example, []).kind).toBe('YES');
    expect(answer(example, ['udhari late']).kind).toBe('YES_AFTER');
    expect(answer({ ...example, udhariPaise: rs(25_000) }, [])).toEqual({ kind: 'OVER', amountPaise: rs(5000) });
    expect(answer({ ...example, udhariPaise: rs(20_000) }, []).kind).toBe('NEW_ORNAMENTS');
    expect(answer({ ...example, goldValuePaise: 0 }, []).kind).toBe('UNSECURED');
  });
});
