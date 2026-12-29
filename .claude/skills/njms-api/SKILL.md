---
name: njms-api
description: Standard pattern for adding or editing an NJMS API route. Use for any file under src/app/api.
---
# API route checklist

Order inside a handler:
1. `getSessionUser()` from `@/server/auth`; 401 if missing.
2. `assertCapability(user.role, '<CAPABILITY>')` from `@/server/permissions`; return 403 on failure.
3. Validate the body with a zod schema. Never trust client totals; recompute with `src/domain`.
4. For money or stock POSTs, wrap in `handleIdempotency(req.headers.get('Idempotency-Key'), user.id, route, fn)` from `@/server/idempotency`. Bodies must be JSON-safe (no raw BigInt).
5. All writes in one `db.$transaction(async (tx) => ...)`, including `writeLog({ tx, ... })` from `@/server/services/activityLog`.
6. Respond with `safeJsonResponse` from `@/lib/json`.

Many existing routes skip steps 2-4, so do not copy a neighbouring route without checking it against this list.
