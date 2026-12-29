---
name: njms-db
description: Change or query the NJMS Prisma/MySQL schema, migrations and ledgers. Use for any database work.
---
# Database

- Find a model: Grep `model <Name> ` in `APP_MAP.md`, then Read only that line range of `prisma/schema.prisma`. Never read the whole schema.
- Money `BigInt` paise, weight integer mg, percentages basis points.
- Ledgers (payments, credit/girvi events, stock and cash movements) are append-only. Correct with a reversal row and a reason.
- Multi-step writes go in one `db.$transaction` with the audit log inside it.
- Schema changes: propose first. `prisma/migrations` holds only the init migration, and local data may have been synced outside it, so check `npx prisma migrate status` before `npm run prisma:migrate`.
- Never run `migrate reset` or `db push --accept-data-loss` without the owner's approval.
- After a change: `npx prisma generate`, `npm run typecheck`, `npm run context`.
