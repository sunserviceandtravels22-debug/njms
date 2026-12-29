// Implements: Doc 14 §9 & §10

import { PrismaClient } from '@prisma/client';

// Global BigInt JSON serialization polyfill
if (typeof BigInt !== 'undefined' && !(BigInt.prototype as any).toJSON) {
  (BigInt.prototype as any).toJSON = function (this: bigint) {
    return this.toString();
  };
}

export function resolveDatabaseUrl(): string {
  const url = (process.env.DATABASE_URL ?? '').trim();

  if (!url) {
    throw new Error('DATABASE_URL environment variable is required.');
  }

  // Ensure connection_limit is tuned if not present
  if (!url.includes('connection_limit=')) {
    const separator = url.includes('?') ? '&' : '?';
    return `${url}${separator}connection_limit=5&pool_timeout=20&connect_timeout=15`;
  }

  return url;
}

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

const dbUrl = resolveDatabaseUrl();
process.env.DATABASE_URL = dbUrl;

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    datasources: {
      db: { url: dbUrl },
    },
    transactionOptions: {
      maxWait: 10000,
      timeout: 30000,
    },
    log: process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error'],
  });

if (!globalForPrisma.prisma) {
  // A closed day takes no new money entries, even from routes that do not post to accounts
  db.$use(async (params, next) => {
    if (params.model === 'Payment' && (params.action === 'create' || params.action === 'createMany')) {
      const lock = await db.setting.findUnique({ where: { key: 'accounting.periodLocks' } });
      const closed = (lock?.value as { closedThroughDate?: string } | null)?.closedThroughDate;
      const rows: Array<{ businessDate?: Date | string }> = [params.args?.data ?? []].flat();
      if (closed && rows.some((r) => r.businessDate && new Date(r.businessDate).toISOString().slice(0, 10) <= closed)) {
        throw new Error(`PERIOD_LOCKED: The day is closed up to ${closed}. The owner can reopen it on the Day Close screen.`);
      }
    }
    return next(params);
  });
}

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = db;
}
