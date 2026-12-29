---
name: njms-map
description: Find where NJMS code lives (page, API route, service, domain file, Prisma model). Use before searching or reading files.
---
# Find code without reading everything

1. If files were added, moved or removed, run `npm run context`.
2. Search `APP_MAP.md` with Grep for the module word (girvi, credit, memo-in, repledge, sales, inventory). Do not read the whole file.
3. A model line gives `L<start>-<end>`: Read only that range of `prisma/schema.prisma`.
4. For screens over 500 lines, Grep for the handler or label first, then Read that range.

Flow: `src/app/(app)/<page>` -> `fetch` `src/app/api/v1/<route>` -> `src/server/services` -> `src/domain` (pure) and Prisma.

Docs: Grep `^## ` in `docs/<file>` to get section line numbers, then Read only that section.
`APP_CONTEXT.md` is background prose. Open it only for architecture questions.
