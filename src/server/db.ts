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

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = db;
}
