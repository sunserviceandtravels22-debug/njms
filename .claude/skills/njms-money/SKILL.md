---
name: njms-money
description: NJMS rules and formulas for money, weight, purity, Girvi and credit interest, GST and LTV. Use when changing any calculation.
---
# Calculations

Units: money = integer paise (BigInt), weight = integer mg, rates = basis points or ppt. Never store floats.

| Need | File |
|---|---|
| Rupee/paise, line value, making, GST | `src/domain/money.ts` |
| mg/gram, net weight | `src/domain/weight.ts` |
| Girvi interest and duration | `src/domain/interest/girviInterest.ts`, `projection.ts` |
| Credit (udhari) interest | `src/domain/interest/creditInterest.ts` |
| Purity, valuation, LTV meters | `src/domain/girvi/girviValuation.ts` |
| Partial release | `src/domain/girvi/releaseCheck.ts` |
| Sale lines, tax, tender split | `src/domain/sales/sarafaSaleCalc.ts` |

Behaviour in the code today:
- Round half up: `roundHalfUp` in `money.ts`.
- Girvi month = 30 days; the pledge day counts. Default mode `COMPOUND_YEARLY`, partial month `PRORATA_DAYS`, minimum 1 month.
- GST regimes: `STANDARD_3PCT`, `MARGIN_SCHEME_RULE_32_5`, `EXEMPT`.
- Valuation deducts 35% by default (65% LTV). `releaseCheck.ts` defaults to a 0.5 lendable factor. Ask the owner which applies before relying on either default.

Rules: rates, GST and LTV come from settings. Put the formula in `src/domain` with a test beside it (golden tests: `docs/03_TECH.md` §8.7).
