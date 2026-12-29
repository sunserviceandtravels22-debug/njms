// Implements: FR-PLT-02
import { describe, expect, it } from 'vitest';
import { afterWrongTry, idleTooLong, passwordProblem, pinProblem } from './loginRules';

describe('sign-in rules', () => {
  it('locks on the fifth wrong password', () => {
    expect(afterWrongTry(3).lockedUntil).toBeNull();
    expect(afterWrongTry(4).lockedUntil).toBeInstanceOf(Date);
  });
  it('signs out after the idle time, unless switched off', () => {
    const now = new Date('2026-01-01T12:00:00Z');
    const seen = new Date('2026-01-01T11:00:00Z');
    expect([idleTooLong(seen, 30, now), idleTooLong(seen, 90, now), idleTooLong(seen, 0, now)]).toEqual([true, false, false]);
  });
  it('rejects weak passwords and PINs', () => {
    expect([passwordProblem('short'), pinProblem('12'), pinProblem('1234')]).toEqual([expect.any(String), expect.any(String), null]);
  });
});
