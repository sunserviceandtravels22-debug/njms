---
name: njms-check
description: Verify NJMS changes with typecheck and tests, showing only failures. Use after editing code.
---
# Verify

Run in Bash from `njms/`:

```bash
npm run typecheck 2>&1 | grep -E 'error TS' | head -20
npx vitest run --reporter=dot 2>&1 | tail -30
```

- No output from the first command means typecheck passed.
- While iterating, run one test file: `npx vitest run src/domain/money.test.ts`.
- ESLint is not installed, so skip `npm run lint`.
- If routes, pages, modules or models were added, moved or removed, run `npm run context`.
- Report failures with their output. Do not paste passing logs.
