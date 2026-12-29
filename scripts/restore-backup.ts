// Implements: NFR-05 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §14
// Restore a .njms backup into a NEW, EMPTY database.
//   RESTORE_DATABASE_URL=mysql://user:pass@host/newdb BACKUP_ENCRYPTION_KEY=... npm run backup:restore -- <file>
// Create the tables first: DATABASE_URL=<same url> npx prisma db push
import { readFileSync } from 'node:fs';
import { PrismaClient } from '@prisma/client';
import { open, restore } from '../src/server/backup/backupFormat';

async function main() {
  const file = process.argv[2];
  const url = process.env.RESTORE_DATABASE_URL;
  if (!file || !url) {
    console.error('Usage: RESTORE_DATABASE_URL=... BACKUP_ENCRYPTION_KEY=... npm run backup:restore -- <file.njms>');
    process.exit(1);
  }
  const backup = open(readFileSync(file), process.env.BACKUP_ENCRYPTION_KEY ?? '');
  console.log(`Backup of ${backup.createdAt}:`, Object.values(backup.counts).reduce((a, b) => a + b, 0), 'rows');
  const client = new PrismaClient({ datasources: { db: { url } } });
  try {
    await restore(client, backup);
    console.log('Restored. Row counts match. Money totals in the backup (paise):', backup.totals);
  } finally {
    await client.$disconnect();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
