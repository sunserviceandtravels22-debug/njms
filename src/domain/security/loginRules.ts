// Implements: FR-PLT-02 | Doc: 03_TECH §10
export const MAX_WRONG_TRIES = 5;
export const LOCK_MINUTES = 15;
export const DEFAULT_IDLE_MINUTES = 30;

/** What to record after a wrong password. */
export function afterWrongTry(failedSoFar: number, now = new Date()) {
  const failed = failedSoFar + 1;
  return failed >= MAX_WRONG_TRIES
    ? { failedLogins: 0, lockedUntil: new Date(now.getTime() + LOCK_MINUTES * 60_000) }
    : { failedLogins: failed, lockedUntil: null };
}

export const idleTooLong = (lastSeen: Date, idleMinutes: number, now = new Date()) =>
  idleMinutes > 0 && now.getTime() - lastSeen.getTime() > idleMinutes * 60_000;

export const passwordProblem = (password: string) => (password.length < 8 ? 'Password needs at least 8 characters' : null);
export const pinProblem = (pin: string) => (/^\d{4,6}$/.test(pin) ? null : 'PIN must be 4 to 6 digits');
