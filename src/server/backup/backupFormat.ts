// Implements: NFR-05, FR-PLT-09 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §14
// The backup file: every table as JSON, compressed and encrypted (AES-256-GCM).
// No app imports here, so the restore script can use it on its own.
import crypto from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { Prisma, type PrismaClient } from '@prisma/client';

const MAGIC = Buffer.from('NJMSBK1\n');
/** Sign-ins and one-time keys are not worth keeping and are unsafe to copy. */
export const SKIPPED_TABLES = ['Session', 'IdempotencyKey', 'HealthProbe'];

export interface Backup {
  createdAt: string;
  counts: Record<string, number>;
  totals: Record<string, string>;
  tables: Record<string, Array<Record<string, unknown>>>;
}

const models = () => Prisma.dmmf.datamodel.models.filter((m) => !SKIPPED_TABLES.includes(m.name));
const delegate = (client: unknown, model: string) => (client as any)[model[0].toLowerCase() + model.slice(1)];
const keyFrom = (secret: string) => {
  if (!secret || secret.length < 16) throw new Error('Set BACKUP_ENCRYPTION_KEY (at least 16 characters) before taking a backup.');
  return crypto.createHash('sha256').update(secret).digest();
};

const plain = (_: string, value: unknown) => (typeof value === 'bigint' ? value.toString() : value);

export async function collect(client: PrismaClient): Promise<Backup> {
  // One transaction, so the tables agree with each other
  return client.$transaction(
    async (tx) => {
      const tables: Backup['tables'] = {};
      const counts: Backup['counts'] = {};
      for (const m of models()) {
        tables[m.name] = await delegate(tx, m.name).findMany();
        counts[m.name] = tables[m.name].length;
      }
      const sum = (table: string, field: string) =>
        (tables[table] ?? []).reduce((n, r) => n + BigInt((r[field] as bigint | number | null) ?? 0), 0n).toString();
      return {
        createdAt: new Date().toISOString(),
        counts,
        totals: {
          paymentsPaise: sum('Payment', 'amountPaise'),
          salesPaise: sum('Sale', 'totalPaise'),
          girviPrincipalPaise: sum('GirviLoan', 'principalPaise'),
          udhariPaise: sum('CustomerCredit', 'outstandingPrincipalPaise'),
          stockNetMg: sum('InventoryItem', 'netWeightMg'),
        },
        tables,
      };
    },
    { timeout: 120000, maxWait: 20000 },
  );
}

export function seal(backup: Backup, secret: string): Buffer {
  const key = keyFrom(secret);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(gzipSync(Buffer.from(JSON.stringify(backup, plain)))), cipher.final()]);
  return Buffer.concat([MAGIC, iv, cipher.getAuthTag(), body]);
}

/** Decrypt and check. A wrong key or a damaged file fails here. */
export function open(file: Buffer, secret: string): Backup {
  if (!file.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('This is not an NJMS backup file.');
  const at = MAGIC.length;
  const decipher = crypto.createDecipheriv('aes-256-gcm', keyFrom(secret), file.subarray(at, at + 12));
  decipher.setAuthTag(file.subarray(at + 12, at + 28));
  let body: Buffer;
  try {
    body = Buffer.concat([decipher.update(file.subarray(at + 28)), decipher.final()]);
  } catch {
    throw new Error('Wrong backup key, or the file is damaged.');
  }
  return JSON.parse(gunzipSync(body).toString('utf8'));
}

/** Put a backup into an EMPTY database that already has the tables. Refuses to touch one holding data. */
export async function restore(client: PrismaClient, backup: Backup) {
  for (const m of models()) {
    if ((await delegate(client, m.name).count()) > 0) {
      throw new Error(`The database is not empty (${m.name} has rows). Restore only into a new, empty database.`);
    }
  }
  await client.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 0');
      for (const m of models()) {
        const rows = (backup.tables[m.name] ?? []).map((row) => {
          const out: Record<string, unknown> = {};
          for (const f of m.fields) {
            if (f.kind === 'object' || !(f.name in row)) continue;
            const value = row[f.name];
            if (value === null) {
              if (f.type !== 'Json') out[f.name] = null;
              continue;
            }
            if (f.type === 'BigInt') out[f.name] = BigInt(value as string);
            else if (f.type === 'DateTime') out[f.name] = new Date(value as string);
            else if (f.type === 'Bytes') out[f.name] = Buffer.from((value as { data: number[] }).data);
            else out[f.name] = value;
          }
          return out;
        });
        for (let i = 0; i < rows.length; i += 500) {
          await delegate(tx, m.name).createMany({ data: rows.slice(i, i + 500) });
        }
      }
      await tx.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 1');
    },
    { timeout: 600000, maxWait: 20000 },
  );
  const wrong: string[] = [];
  for (const m of models()) {
    const count = await delegate(client, m.name).count();
    if (count !== (backup.counts[m.name] ?? 0)) wrong.push(`${m.name}: ${count} of ${backup.counts[m.name] ?? 0}`);
  }
  if (wrong.length) throw new Error(`Row counts do not match: ${wrong.join(', ')}`);
}
