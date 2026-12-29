// Implements: FR-PLT-03, FR-PLT-12 | Doc: 03_TECH §10
// One place that decides who may save, and that one press saves once.
import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { db } from '@/server/db';
import { hasCapability, type Capability } from '@/server/permissions';

const REPEAT_WINDOW_MS = 30_000;

/** Returns a claim key, or null when the same request was just saved. */
async function claim(req: NextRequest, userId: string): Promise<string | null> {
  const sent = req.headers.get('Idempotency-Key');
  const source = sent ?? `${userId}|${req.method}|${req.nextUrl.pathname}${req.nextUrl.search}|${await req.clone().text()}`;
  const key = crypto.createHash('sha256').update(source).digest('hex');
  // Without a key from the screen, the same details are accepted again after a short wait
  if (!sent) {
    await db.idempotencyKey.deleteMany({ where: { key, createdAt: { lt: new Date(Date.now() - REPEAT_WINDOW_MS) } } });
  }
  try {
    await db.idempotencyKey.create({
      data: { key, userId, route: req.nextUrl.pathname.slice(0, 120), status: 'PROCESSING' },
    });
    return key;
  } catch (error: any) {
    if (error?.code === 'P2002') return null;
    throw error;
  }
}

const release = (key: string) => db.idempotencyKey.delete({ where: { key } }).catch(() => undefined);

/**
 * Wrap a saving route: signed in, allowed for this role and, with `once`, not a repeat of the same save.
 */
export function guard<Context>(
  capability: Capability,
  handler: (req: NextRequest, context: Context) => Promise<Response>,
  options: { once?: boolean } = {},
) {
  return async (req: NextRequest, context: Context): Promise<Response> => {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    if (!hasCapability(user.role, capability)) {
      return NextResponse.json(
        { ok: false, error: 'Your login is not allowed to do this. Ask the owner.' },
        { status: 403 },
      );
    }
    if (!options.once) return handler(req, context);

    const key = await claim(req, user.id);
    if (!key) {
      return NextResponse.json(
        { ok: false, code: 'ALREADY_SAVED', error: 'This was just saved. Check the list before pressing again.' },
        { status: 409 },
      );
    }
    try {
      const response = await handler(req, context);
      // A refused or failed save may be tried again at once
      if (response.status >= 400) await release(key);
      return response;
    } catch (error) {
      await release(key);
      throw error;
    }
  };
}
