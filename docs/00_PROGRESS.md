# 00 · Progress Tracker (living document, agent updates this)
**Legend:** ☐ not started · ◐ in progress · ✔ done and tested · ⚠ blocked/drift
**Rule:** update this file in the same change as the code. Never mark ✔ without tests and a commit reference.

## Part 10 build (30 Dec 2026)

Plans: `docs/plans/2026-12-30-part10*.md`. Built and merged into `main` on this machine. **Not pushed, and the live database is not migrated.**
Tests: 231 unit, 97 database, typecheck and production build pass; main screens measured at 360, 768, 1024 and 1440 px on made-up records. The six new migrations were rehearsed on a local copy of the 30 Dec backup (the only schema difference left is the old JewelleryTaxonomy index).

| Stage | Built | Commit |
|---|---|---|
| 10A faults: girvi, vendor girvi, auction, delivery, karigar, receipts, search, stuck work (F1-F14, F16, F17, F22, F23, F26, F27) | yes | 5797cf4, ee9358c, 524cd21, 174bd21 |
| 10M places and dabbas (F28, F29) | yes, core | 9c4ed51 |
| 10B can we lend more | yes | c9edcf5 |
| 10K papers, 10L buy-back | yes, core papers | cd85846 |
| 10D one work list, 10C drafts | yes | 55da128 |
| 10E girvi tabs, 10F new girvi form | yes | b33467d |
| 10G vendor girvi, 10H udhari | yes, core | 1af2bd4 |
| 10I search, 10J orders | yes, core | 40c9225 |

Before going live: back up, `npx prisma migrate deploy` (20270107 to 20270112), then push `main`.

Not built from the plans:
- Places: camera scanning (a USB or Bluetooth scanner or typing works), dabba photos, lid slip, offline scan queue, fetch list sorted by place, "sold from" on a bill, day-open list of dabbas to bring out, a "To check" place for returns.
- Lending: kept figure per customer for long lists, exposure report, "room you could lend" on the dashboard, jangad counted switch.
- Papers: overdue notices, lost-ticket and nominee declarations, estimates, sales return and cancel notes, repair slips, refinery and memo return challans, account statements as numbered papers; sales bills keep their old layouts; language is shop-wide; WhatsApp sends text only.
- Buy-back: B1, B2, B7, B11 and the refusals are tests; the other cases are not.
- Large lists: saved views and column choice are on girvi only; bulk select is on the work list only.
- Work list: print a round list, give to another staff member, bulk date setting for an old backlog, offline copy.
- Drafts: one per form (not two half-done girvi), no "what changed" before continuing, not cleared at sign-out, none for customer and settings forms.
- Girvi: the ticket is sections, not tabs; no one payment across several tickets, no merging tickets, no renewal pre-fill, no ornament photos, ID cannot be made compulsory.
- Vendor girvi: more money on the same lot, moving or renewing a lot, a rate change from a date, vendor selling packets, ticking a statement; recall details stay in the activity log.
- Udhari: set-off against advance or metal held.
- Search and orders: the pickers share one matching but are still separate components; the four-step order form, delivery through the billing screen, several pieces or part delivery per order, repair short form.
- 01_PRD, 02_DESIGN and 03_TECH are not updated for Part 10.

## Part 9 build (30 Dec 2026)

Plan: `docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md`. Live database migrated and `main` pushed (3157648) on 30 Dec 2026; the owner confirmed the new dashboard on the live site.
Tests: 209 unit, 54 database, typecheck and production build pass; pages measured at 320 to 1440 px on made-up records.

| Stage | Built | Commit |
|---|---|---|
| Access, settings save, no made-up rates | yes | 20f5083 |
| Phone menu and page tabs | yes (no pinned pages) | 33c022e |
| Cash and bank | yes | b940147 |
| Stock: add many, stock accounts, tray weighing | yes, core cases | 26987f9 |
| Settings centre | yes, not every field in the plan | e6a4a57, df584b7 |
| Profit and costs | yes | 15e5bd3 |
| Day open and close | yes | 24d5a26 |
| Activity log | yes | 52124fa |
| Dashboard | yes | f1d02f5 |
| Numbering, card tables, large figures | yes | 252bf5d and later |

Differs from the plan:
- A bill made after today is closed keeps today's date; its cash is expected in the next opening count. (Choice 1 said it moves to the next business day.) A setting refuses it instead.

Not built yet:
- Day: "day ends at" time, sending the day summary.
- Settings: logo, signature, UPI QR, yearly numbering restart, paper size, discount limit by role, credit limit, month lock, search, reset to default.
- Stock: splitting and joining lots, stock take by scanning, photos while adding many, return to supplier and melt from the item.
- Cash: monthly repeat entries, bill photo, bank statement tick-off, one entry split over two ways of paying.
- Part 8: new udhari screens, instalments, follow-up list.

Go-live: backup `njms-backups/2026-12-30-00-16-47` (restore test passed), rehearsed on a copy, then cash_entries, trays, cost_estimate and business_day applied. Live schema matches the code.
Known: the activity log's tamper check reports entry 81 (27 Dec). The entry before it was already missing in the 29 Dec backups; the check stops there, so later entries are not checked by it.
01_PRD, 02_DESIGN and 03_TECH are not updated for Part 9.

## Decisions log
| Date | Decision | Docs updated |
|---|---|---|
| 2026-09-28 | Stack: Next.js + MySQL on Hostinger managed Node.js (replaces Supabase/Postgres in Appendix A) | 01, 03 |
| 2026-09-28 | Configurable GST toggle (`gstEnabled` setting + `Sale.gstEnabled` snapshot column): allows turning GST calculation ON/OFF shop-wide | 01, 02, 03 |
| 2026-09-28 | In-app direct WebP image upload pipeline (quality 0.92) & deterministic naming algorithm `{KIND}_{DATE}_{HASH}_{CUID}.webp` | 01, 02, 03 |
| 2026-10-09 | Module 12 & 13 Integration: RateSnapshot versioning, ActivityLog SHA-256 chain, Alert Engine, C-122 MultiSelectList, ItemClass/TrackingMode, Wholesaler Memo-In & Settlement Queue | 12, 13, 03 |
| 2026-10-09 | GitHub repo created & synced: https://github.com/sunserviceandtravels22-debug/njms | 00_PROGRESS |
| 2026-10-09 | Hostinger MariaDB (srv2209.hstgr.io:3306/u148306822_njms) live verified: 54 tables created via `prisma db push`, initial seed executed (Owner user, fund accounts, cash categories, storage locations) | HOSTINGER_DEPLOYMENT_GUIDE |
| 2026-10-10 | Doc 14 Hostinger Deployment & Database Connectivity Pack implemented: BigInt-safe JSON serialization (`src/lib/json.ts`, server polyfill), adaptive reverse-proxy auth cookies, HealthProbe model & baseline migration `20261010000000_init` applied to Hostinger DB, fail-fast env schema, persistent uploads (`src/lib/storage.ts`), /api/health and /api/health/db, verification scripts (db:check, db:deploy, verify:deploy), DEPLOYMENT_FINDINGS.md, DEPLOY_RUNBOOK.md, ROLLBACK.md | 14_HOSTINGER_DEPLOYMENT_DB_CONNECTIVITY, DEPLOYMENT_FINDINGS, DEPLOY_RUNBOOK |
| 2026-12-29 | Claude Code context hooks (`.claude/settings.json` + `scripts/claude-context-hook.mjs`): refresh APP_MAP.md and save/replay a resume note at session start and end of each turn | 00_PROGRESS |
| 2026-12-29 | Urgent fixes after a restore-tested backup (`scripts/db-backup.mjs`): girvi interest uses payment dates; vendor girvi amount entered; no lending limits or s.179 block; POS stock check and duplicate-save guard; GST on/off and jewellery rate from settings; customer merge moves all records; audit log not deletable; day close uses India date. Tests: 126 unit + 3 temporary end-to-end on a local test database. Not done: day lock, GL posting for voids/orders, jangad money, making-charge GST rate, hardcoded 3% in purchase/reports/memo. |
| 2026-12-29 | Sale cancel, return and exchange now reverse or post money, accounts, udhari, metal and stock (`server/services/saleReversal.ts`); backup status no longer shows fixed replication text. Checked on a temporary local test database. |
| 2026-12-29 | Custom order advance, cancellation and delivery now post to accounts; delivery balance goes on udhari; delivered orders cannot be cancelled. Quoted prices include GST (owner decision); the tax is taken out of the price on delivery. |
| 2026-12-29 | Jangad deposits reach cash and accounts and can be returned on settlement; a piece is sold only through a bill on the Sales screen; a defaulted piece becomes money owed. |
| 2026-12-29 | Day open and close: cash in hand worked out on the server, counted difference posted to cashbook and accounts, closing locks the day, owner can reopen with a reason. Cash totals now include reversal rows (cancelled amounts were still being counted). |
| 2026-12-29 | Opening balances: old girvi loans (with repaid principal and paid interest) and old udhari can be entered one by one without moving cash; locking starts the cashbook from the opening cash and bank. Not built: Excel import, old vendor girvi, memo, karigar and wholesaler entries. |
| 2026-12-29 | Look changed to `DESIGN-airtable.md` in shared styles: colour tokens, type, radius, buttons; old pink and purple action colours replaced. Screen-by-screen layout work is still to do. |
| 2026-12-29 | Billing screen rearranged (items first, bill details folded, payment column stays in view on PC, total and Take payment fixed on phone). The cart no longer starts with a sample 10 g item. Phone top bar no longer overflows. |
| 2026-12-29 | Girvi list rearranged: cards with status in words and amount due today; calculator and rates closed by default; new loan form is full screen on phone with fixed Save. Not done: 5-step new loan flow, draft per step, photos on cards. |
| 2026-12-29 | Width check of 40 list and form pages: no sideways spill at 360 px (after fixing Old Gold, Sales History and Reports) or 768 px. Phone form fields are 16 px and 44 px high everywhere. Not measured: pop-ups and detail pages. |
| 2026-12-29 | Stock movement ledger (new tables StockMovement, DocumentSnapshot); role check and repeat-save protection on every saving route; accounts entries for cash book, udhari, memo sales and losses, purchase lots, packet swaps. Database flow tests: `npm run test:db`. |
| 2026-12-29 | Shop rules in Settings; all-packets view with ratio meter; Customer 360 page; 21 reports with Excel/print; bills saved as issued and without made-up shop details; dashboard today figures; full encrypted backup and tested restore; staff logins, lockout, idle sign-out. 149 unit tests, 11 database flow tests, 44 pages opened on the built app. **Not done:** franchise/branches (after the 30-day paper check), document template editor, automatic off-site backup copies, splitting the large screens, Excel import of opening balances. |
| | Girvi compounding convention (periods restart at each payment): **pending owner confirmation** | 03 §8.4 |
| 2026-12-29 | Planned, not built: wholesaler metal account (bhav katna), billing from stock only, metal position, menus. Waiting for owner answers: `docs/plans/2026-12-29-part1-wholesaler-metal-billing-plan.md`. Purchase-lot accounts posting is on a route no screen calls; the Rate Cut Queue posts nothing to accounts. | plan §1, §12 |
| 2026-12-29 | Planned, not built: customer list and 360 (part2), bills, receipts, Khata 360 and calculations (part3), remaining items and build order (part4), in `docs/plans/2026-12-29-part*.md`. Found: profit and loss default period is empty from 1 Jan to 31 Mar; compound udhari restarts on payment; percent making of 100 reads as 100%. | part4 §3 |
| 2026-12-29 | Planned, not built: stock module (part5), dashboard (part6), sales history (part7), mockup in `docs/plans/mockups/`. Found: `/api/v1/reports` and `/api/v1/sales/history` report profit as a fixed 15% of the sale; dashboard girvi figures leave out overdue loans; stock and sales lists stop at 100 and 150 rows. | part4 §3 |
| 2026-12-29 | Built, stage 0 (urgent fixes): India date for every saved and shown day; financial year default; percent making always basis points; Khata breakdown button and stale figures; Report Centre from real records (no 15% profit, no assumed GST or rates); old history screen redirects to Sales; dashboard includes overdue girvi and udhari interest, cards open their lists. 157 unit, 11 database flow tests. Not yet live. | part4 §3 |
| 2026-12-29 | Built, stage 1 (billing from stock): no typed-in metal lines; metal, purity, tag from stock; rate by purity with no made-up rates; item making charge; wastage, hallmark and making defaults in Settings; repair or polish charge (migration `20261230000000_sale_service_charge`); old `POST /api/v1/sales` removed. 158 unit, 13 database flow tests. Not yet live. | part1 §7 |
| 2026-12-29 | Built, stage 2 (one interest engine): compounding no longer restarts on a payment for new udhari; existing accounts keep their rule until the owner switches them at `/credit/interest-check` (migration `20261231000000_udhari_interest_rule`); vendor girvi shows interest owed to date; fixed: interest paid to a financier counted as principal and could close the loan. 14 database flow tests. Month counting (30-day blocks) unchanged, awaiting owner choice. Not yet live. | part3 §5 |
| 2026-12-29 | Built, stage 3 (FR-PUR-04, 08, 09, 10): wholesaler accounts with gram and rupee balances, receive goods, rate cut, cash and metal payments, returns, opening balances, reversal, health check; cost of goods posted at sale and reversed on return; memo goods go on the wholesaler account; billed items cannot be deleted; old rate screens retired. Migration `20270101000000_wholesaler_accounts`. 164 unit, 20 database tests. Not yet live. Not done: cashbook "vendor payment" is not linked to a wholesaler; no bill photo. |
| 2026-12-29 | Built, stage 4 (stock module): one Stock page with Items (server paging, filters, sort, totals for all matches, cards or table), Overview, Categories, Ageing, Movements, Stock check (names what was not scanned, counts a tag once); item page with history, source, profit and correction with a reason; cost hidden from staff. Not done: single merged add-stock flow (Add stock, Add many and wholesaler receive remain), column chooser, saved filters. |
| 2026-12-29 | Built, stage 5 (FR-INV-15): metal position counts wholesaler grams, customer metal deposits and fixed-price orders, shows held-for-others separately, no made-up rates, daily history; tray weighing kept; menus rearranged with a Wholesalers group. |
| 2026-12-29 | Built, stage 6 (documents): one print path that puts only the document on paper (A4, A5, 80 mm); non-GST bills show no HSN, taxable or tax columns and lines; GST percentages follow the rate charged; shop name hidden on girvi papers and vendor slips unless switched on in Settings; vendor packet slip added. PDF is through the print window; sharing a file needs a new library (not added, awaiting approval). |
| 2026-12-29 | Built, stage 7 (sales history): date ranges including this financial year, search and filters, totals over every match, paging, bill panel with return, exchange over all stock and cancel with a reason, summary charts; profit from recorded cost (owner), shown as not known otherwise, also in the Report Centre. |
| 2026-12-29 | Built, stage 8 (customer list and page): sort by money owed, lateness, last visit, buyer, name, with dues including interest; customer page opens each bill, girvi, udhari and receipt on the spot, printable receipts, vendor-packet tab, date filter, facts and four charts. The older popup is still used for editing profile, KYC and metal. |
| 2026-12-29 | Built, stage 9 (dashboard): to-do list from udhari, girvi, orders, jangad, memo, financiers, wholesalers, HUID, rate and backup; owed-to-you against you-owe with cash by the books; hide amounts; "later" per device. |
| 2026-12-29 | Built, stage 10 (slips and day opening): the to-do list and position also open the day-close screen; order booking slip; cash receipt and payment vouchers. **Not built:** Excel import of starting figures, five-step girvi form, automatic off-site backup (needs a destination and sign-in), separate GST rate on making (needs CA advice: it changes tax charged), splitting large screens, branches. |
| 2026-12-29 | Checked: 170 unit and 20 database tests; production build; every screen opened at 360 px on a throwaway database with made-up records; new screens also at 1280 px; the 3 new migrations applied to a copy of the live structure. Fixed during the check: the Settings screen crashed (a setting added after an early exit). **Not live: nothing pushed, live database not migrated.** |
| 2026-12-29 | **Live:** database backed up (106 tables, 574 rows, restore test passed), 3 migrations applied, live structure matches the code, books and stock agree; pushed `6ab175d` to main. Deployment itself not checked from here. Not built: "Add to stock" shortcut on the billing screen (part1 §7). |
| 2026-12-29 | "Add to stock" on the billing screen: own or old stock, or from a wholesaler (grams recorded on their account), then straight onto the bill. Checked on a throwaway database at 360 px: both paths, then the bill saved. Pushed to main; no database change. | part1 §7 |
| 2026-12-29 | Planned, not built: udhari ledger and Khata 360 (`docs/plans/2026-12-29-part8-udhari-khata.md`). **Correction:** the Khata breakdown tab still crashes; the stage 0 change did not fix it and was not checked on screen. Money faults F1 to F15 reproduced on a test copy; live records checked, none affected. | part8 |
| 2026-12-29 | **Live** (pushed cf0fda6; live database backed up to 2026-12-29-22-26-30 and migrated first): udhari money faults F1 to F15 and the breakdown crash (plan part 8, stages 8-fix, 8A, 8B and rate-change history). Receipts can be reversed, cheques cleared or bounced, extra money is held as advance, terms change from today, waivers above the round-off need the owner. Migration `20270102000000_udhari_entries` applied. 180 unit and 29 database tests; breakdown, payment, bounce and reversal checked on screen at 360px. Not built: new list and account screens, instalments, follow-up list. Found: older udhari receipts were never entered in the accounts. | part8 |
| 2026-12-29 | Planned, not built: phone menu, day open/close, settings, dashboard, profit, large figures, stock add-many, tray weighing, cash and bank, audit log (`docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md`). Urgent faults U1 to U9 found: staff can read profit and the audit log; false settings save; sample shop details live; made-up gold rate; sub-pages unreachable on phone; made-up stock rows in Add many; cash totals wrong past 50 entries; cash entries have no purpose; bank settlement doubles money. U6 to U9 have not touched live records. | part9 |
| 2026-12-29 | Found, not changed: the files in `prisma/migrations` do not create 47 of the tables (the live database has them), so a fresh install would fail. |

## Open questions (from PRD §9)
| # | Question | Answer | Blocks |
|---|---|---|---|
| 1 | Exact Hostinger plan (Node.js + MySQL)? | Hostinger Managed Node.js Web App (Node 20.x LTS) + MariaDB 11.8.9-MariaDB-log on srv2209.hstgr.io:3306 | Resolved (Doc 14) |
| 2 | Label printer model / roll size, scanner model? | | M4 |
| 3 | State, pawnbroker licence, rate caps, notice periods? | | M7 |
| 4 | GST registration, HSN, HUID applicability? | | M5 |
| 5 | Default girvi rates (gold/silver) and compounding? | | M7 |
| 6 | Categories and purities for SKU master? | | M3 |
| 7 | Users/devices count; second shop later? | | M1 |
| 8 | Existing data format, opening balances? | | M10 |
| 9 | Logo, address, GSTIN, invoice layout? | | M5 |

## Milestones
| Code | Milestone | Status | Started | Done | Commit | Notes |
|---|---|---|---|---|---|---|
| M0 | Baseline and audit of barcode app | ✔ | 2026-09-28 | 2026-09-28 | initial-audit | Audit report & FR-BAR-01 checklist completed in docs/appendix/C_barcode_audit.md |
| M1 | Foundation | ✔ | 2026-09-28 | 2026-09-28 | m1-foundation | Mobile-first shell, auth, settings, audit, i18n, money/weight libs, draft hook, idempotency |
| M2 | Customers and search | ✔ | 2026-09-28 | 2026-09-28 | m2-customers | Customer CRM, WebP direct photo upload pipeline, duplicate warning, visual identity avatars, quick-add drawer, exposure banner, global search, safe merge |
| M3 | Inventory and SKU | ☐ | | | | |
| M4 | Barcode Studio | ☐ | | | | |
| M5 | Rates, POS, invoices, old gold, day close | ☐ | | | | |
| M6 | Credit | ☐ | | | | |
| M7 | Girvi | ☐ | | | | |
| M8 | Customer 360, follow-ups, PWA/offline | ☐ | | | | |
| M9 | Reports and dashboard | ☐ | | | | |
| M10 | Migration, backups, hardening, go-live | ☐ | | | | |
| M18 | Cash Flow Core & Day Close | ✔ | 2026-09-28 | 2026-09-28 | m18-cashflow | Gap-free balance chain engine, 1-tap reversals, daily cashbook UI, cash category hierarchy |
| M19 | Smart Names & Analytics Sync | ✔ | 2026-09-28 | 2026-09-28 | m19-cashflow-sync | Automatic cross-module payment ledger posting for POS, Credit, Girvi, Old Gold & Re-pledge |
| M20 | Girvi Re-pledge & Custody Locations | ✔ | 2026-09-28 | 2026-09-28 | m20-repledge | Financier funding planner, re-pledge register, spread profit calculations, custody location register & bulk transfer |
| M21 | Suggestion Calculators & Analytics Snapshots | ✔ | 2026-09-29 | 2026-09-29 | m21-calculators | Lending advisor, redemption advisor, repledge advisor; SuggestionLog + AnalyticsSnapshot schema |
| M22 | Tagging System | ✔ | 2026-09-29 | 2026-09-29 | m22-tagging | TagDef, EntityTag, SmartList; BLOCK_RELEASE + WARN_DISPUTE effects; polymorphic entity support |
| M23 | Purchase Lots & Rate-Open Queue | ✔ | 2026-09-29 | 2026-09-29 | m23-purchase-lots | PurchaseLot, RateFixEvent, ItemCostRevision; rate-fix wizard; bulk cost edit; cash-flow invariant |
| M24 | Multi-Tranche Girvi & Delivery Queue | ✔ | 2026-09-29 | 2026-09-29 | m24-tranches | GirviTranche, PartialReleaseBatch, PaymentAllocation; partial release wizard; delivery queue lanes; interest freeze |
| M25a | Rate Stamp Versioning | ✔ | 2026-10-09 | 2026-10-09 | m25a-rate-stamp | RateSnapshot immutable versioning, domain selectSnapshotVersion, rate missing guards, API routes |
| M25b | ActivityLog Cryptographic Audit Chain | ✔ | 2026-10-09 | 2026-10-09 | m25b-activity-log | ActivityLog SHA-256 hash chaining, verifyChain, audit shim, per-entity & global activity routes, verify cron |
| M26 | Alert Engine & Controls | ✔ | 2026-10-09 | 2026-10-09 | m26-alerts | AlertRule, AlertInstance, dedupe engine, alertService, ack/snooze/resolve APIs, AlertBell C-120, AlertStrip C-121, S-221 UI |
| M27 | MultiSelectList (C-122) | ✔ | 2026-10-09 | 2026-10-09 | m27-multi-select | C-122 reusable list, shift-range, selection invert, limit validation, snapshot API, undo toasts |
| M28 | Extended Inventory Classes & Tracking | ✔ | 2026-10-09 | 2026-10-09 | m28-inventory-ext | ItemClass, TrackingMode, ItemOwnership, ItemWeightRevision, StoneItem, pack variance, cost calculations |
| M30 | Inventory Control Dashboard (S-223) | ✔ | 2026-10-09 | 2026-10-09 | m30-inv-dashboard | S-223 dashboard, market/cost valuations, role-gated cost masking for staff, pure fine metal weight aggregation |
| M35 | Wholesaler Memo-In & Touch Schedules | ✔ | 2026-10-09 | 2026-10-09 | m35-memo-receive | MemoIn, MemoInLine, TouchSchedule, pure touchCalc (RX-W1, RX-W2), S-250 list, S-251 receive wizard, S-253 editor |
| M36 | Conversion Transaction & Settlement Queue | ✔ | 2026-10-09 | 2026-10-09 | m36-settlement | Atomic conversion TX, domain memoConvert, S-254 Settlement Queue, bulkSettleQueue with 300bp variance guard |
| M37 | Wholesaler Approval Register & Compliance | ✔ | 2026-10-09 | 2026-10-09 | m37-memo-register | Running approval register API, exposure limits, hold/return/loss workflows |
| M38 | Cross-Cutting Sync & Data Health | ✔ | 2026-10-09 | 2026-10-09 | m38-data-health | Nightly invariant health check cron (/api/cron/data-health), hash chain validation, orphan item detection |

## Requirement tracker
Columns: Status · Milestone · Screens · Files · Tests · Commit. Fill as work proceeds.

### Platform
| ID | Pri | M | Status | Screens | Files | Tests | Commit |
|---|---|---|---|---|---|---|---|
| FR-PLT-01 Mobile-first responsive | P0 | M1+ | ✔ | all | AppShell.tsx, layout.tsx | build 87kB, responsive 360px | m1-foundation |
| FR-PLT-02 Login, 2FA | P0 | M1 | ✔ | S-01 | login/page.tsx, auth.ts | login/logout endpoints | m1-foundation |
| FR-PLT-03 Roles, PIN | P0 | M1 | ✔ | S-80 | permissions.ts, PinDialog.tsx | RBAC matrix checks | m1-foundation |
| FR-PLT-04 Settings | P0 | M1 | ✔ | S-80 | settings/page.tsx, settings/route.ts | GET/PUT settings API | m1-foundation |
| FR-PLT-05 Audit log | P0 | M1 | ✔ | S-80 | audit.ts, schema.prisma | AuditLog writer | m1-foundation |
| FR-PLT-06 Global search | P0 | M2 | ✔ | S-03 | search/page.tsx, search/route.ts | Universal search API & screen | m2-customers |
| FR-PLT-07 English/Hindi | P1 | M1 | ✔ | all | en.json, hi.json | i18n dictionary toggle | m1-foundation |
| FR-PLT-08 Draft autosave | P0 | M1+ | ✔ | S-04 | useDraft.ts, drafts.ts, DraftBanner.tsx | Dexie IndexedDB autosave | m1-foundation |
| FR-PLT-09 PWA/offline queue | P1 | M8 | ☐ | | | | |
| FR-PLT-10 Backups/export | P0 | M10 | ☐ | S-80 | | | |
| FR-PLT-11 Follow-ups | P1 | M8 | ☐ | S-05 | | | |
| FR-PLT-12 Idempotent submits | P0 | M1 | ✔ | all | idempotency.ts | Idempotency-Key handler | m1-foundation |
| FR-PLT-13 Import wizard | P1 | M10 | ☐ | | | | |

### Customers
| ID | Pri | M | Status | Screens | Files | Tests | Commit |
|---|---|---|---|---|---|---|---|
| FR-CUS-01 Master fields | P0 | M2 | ✔ | S-10,11 | customers/page.tsx, route.ts | Full customer schema & CRUD API | m2-customers |
| FR-CUS-02 Duplicate warning | P0 | M2 | ✔ | S-11 | DuplicateWarningSheet.tsx, check-duplicate/route.ts | Fuzzy match & Side-by-side visual identity sheet | m2-customers |
| FR-CUS-03 Quick-add | P0 | M2 | ✔ | C-07 | CustomerFormDrawer.tsx, CustomerPicker.tsx | Reusable quick-add bottom sheet | m2-customers |
| FR-CUS-04 Tags, limits | P1 | M2+ | ✔ | S-10 | CustomerFormDrawer.tsx | Customer tags (VIP/RISK/BLOCKED) & credit limit | m2-customers |
| FR-CUS-05 Camera capture | P1 | M2+ | ✔ | C-21 | PhotoUploader.tsx, fileStorage.ts | In-App camera & WebP 0.92 upload pipeline | m2-customers |
| FR-CUS-06 Customer 360 | P0 | M8 | ☐ | S-12 | | | |
| FR-CUS-07 Exposure banner | P0 | M2/M6/M7 | ✔ | C-09 | ExposureBanner.tsx, exposure/route.ts | Financial exposure pills & risk status | m2-customers |
| FR-CUS-08 Statement PDF | P1 | M8 | ☐ | S-12 | | | |
| FR-CUS-09 Guarantor link | P2 | later | ☐ | | | | |

### Inventory
| ID | Pri | M | Status | Screens | Files | Tests | Commit |
|---|---|---|---|---|---|---|---|
| FR-INV-01 SKU atomic | P0 | M3 | ☐ | S-23 | | | |
| FR-INV-02 Item record | P0 | M3 | ☐ | S-21 | | | |
| FR-INV-03 Status + movements | P0 | M3 | ☐ | | | | |
| FR-INV-04 List/filters | P0 | M3 | ☐ | S-20 | | | |
| FR-INV-05 Bulk import | P1 | M3+ | ☐ | | | | |
| FR-INV-06 Stock audit | P1 | M3+ | ☐ | S-22 | | | |
| FR-INV-07 Photos | P1 | M3+ | ☐ | C-21 | | | |
| FR-INV-08 Alerts | P2 | later | ☐ | | | | |
| FR-INV-09 Pledged excluded | P0 | M3/M7 | ☐ | | | | |

### Barcode Studio
| ID | Pri | M | Status | Screens | Files | Tests | Commit |
|---|---|---|---|---|---|---|---|
| FR-BAR-01 Preserve original features | P0 | M4 | ☐ | S-60 | | | |
| FR-BAR-02 From inventory | P0 | M4 | ☐ | S-60 | | | |
| FR-BAR-03 Tag designer | P0 | M4 | ☐ | S-60,61 | | | |
| FR-BAR-04 Templates | P0 | M4 | ☐ | S-61 | | | |
| FR-BAR-05 Output modes | P0 | M4 | ☐ | S-60 | | | |
| FR-BAR-06 Barcode value + validation | P0 | M4 | ☐ | | | | |
| FR-BAR-07 Ad-hoc mode | P0 | M4 | ☐ | S-60 | | | |
| FR-BAR-08 Print log | P1 | M4 | ☐ | S-62 | | | |
| FR-BAR-09 Test print, scan test | P1 | M4 | ☐ | S-60 | | | |
| FR-BAR-10 1,000 labels no freeze | P0 | M4 | ☐ | | | | |
| FR-BAR-11 Phone usable | P0 | M4 | ☐ | S-60 | | | |
| FR-BAR-12 State persists | P0 | M4 | ☐ | | | | |

### POS
| ID | Pri | M | Status | Screens | Files | Tests | Commit |
|---|---|---|---|---|---|---|---|
| FR-POS-01 Scanner cart | P0 | M5 | ☐ | S-30 | | | |
| FR-POS-02 Camera scan | P0 | M5 | ☐ | S-30 | | | |
| FR-POS-03 Manual add | P0 | M5 | ☐ | S-30 | | | |
| FR-POS-04 Loud errors | P0 | M5 | ☐ | S-30 | | | |
| FR-POS-05 Pricing engine | P0 | M5 | ☐ | S-31 | | P1 | |
| FR-POS-06 Rates gate | P0 | M5 | ☐ | S-35 | | | |
| FR-POS-07 Discount PIN | P0 | M5 | ☐ | S-31 | | | |
| FR-POS-08 Split payments | P0 | M5 | ☐ | S-31 | | | |
| FR-POS-09 Credit from sale | P0 | M5/M6 | ☐ | S-31 | | | |
| FR-POS-10 Hold bill | P0 | M5 | ☐ | S-04 | | | |
| FR-POS-11 Old gold | P1 | M5 | ☐ | S-34 | | | |
| FR-POS-12 Invoice A4/80mm | P0 | M5 | ☐ | S-32 | | | |
| FR-POS-13 Returns | P1 | M5 | ☐ | S-33 | | | |
| FR-POS-14 Day close | P1 | M5 | ☐ | S-36 | | | |

### Credit
| ID | Pri | M | Status | Screens | Files | Tests | Commit |
|---|---|---|---|---|---|---|---|
| FR-CRD-01 Create + linked sale | P0 | M6 | ☐ | S-41 | | | |
| FR-CRD-02 Terms, penal | P0 | M6 | ☐ | S-41 | | G5 | |
| FR-CRD-03 Payments, allocation | P0 | M6 | ☐ | S-42 | | G6, G10 | |
| FR-CRD-04 Auto status | P0 | M6 | ☐ | S-40 | | | |
| FR-CRD-05 Promise log | P1 | M6 | ☐ | S-41 | | | |
| FR-CRD-06 Reminders | P1 | M6 | ☐ | S-41 | | | |
| FR-CRD-07 Ageing | P1 | M6 | ☐ | S-40 | | | |
| FR-CRD-08 Write-off/settle | P1 | M6 | ☐ | S-41 | | | |
| FR-CRD-09 Statement | P1 | M6 | ☐ | S-41 | | | |

### Girvi
| ID | Pri | M | Status | Screens | Files | Tests | Commit |
|---|---|---|---|---|---|---|---|
| FR-GIR-01 Wizard | P0 | M7 | ☐ | S-51 | | | |
| FR-GIR-02 Articles + defect notes | P0 | M7 | ☐ | S-51 | | | |
| FR-GIR-03 Default rates per metal | P0 | M7 | ☐ | S-51,80 | | | |
| FR-GIR-04 Simple/compound rules | P0 | M7 | ☐ | S-51 | | G1–G4, G9 | |
| FR-GIR-05 Live tenure/payable | P0 | M7 | ☐ | S-52 | | G7, G8 | |
| FR-GIR-06 Redeem calculator | P0 | M7 | ☐ | S-53 | | | |
| FR-GIR-07 Payments | P0 | M7 | ☐ | S-52 | | G6 | |
| FR-GIR-08 Top-up | P1 | M7 | ☐ | S-52 | | | |
| FR-GIR-09 Renewal | P1 | M7 | ☐ | S-52 | | | |
| FR-GIR-10 Part release | P1 | M7 | ☐ | S-52 | | | |
| FR-GIR-11 Redemption + receipt | P0 | M7 | ☐ | S-52 | | | |
| FR-GIR-12 LTV guard | P0 | M7 | ☐ | S-51 | | | |
| FR-GIR-13 Slip print | P0 | M7 | ☐ | S-52 | | | |
| FR-GIR-14 Vault register | P1 | M7 | ☐ | S-54 | | | |
| FR-GIR-15 Notice workflow | P1 | M7 | ☐ | S-52 | | | |
| FR-GIR-16 Customer history on screens | P0 | M7 | ☐ | S-51,52 | | | |
| FR-GIR-17 Wizard drafts | P0 | M7 | ☐ | S-51 | | | |

### Reports
| ID | Pri | M | Status | Screens | Files | Tests | Commit |
|---|---|---|---|---|---|---|---|
| FR-RPT-01 Engine + registry | P0 | M9 | ☐ | | | | |
| FR-RPT-02 Builder UI | P0 | M9 | ☐ | S-71 | | | |
| FR-RPT-03 Release 1 catalog | P0 | M9 | ☐ | S-70 | | | |
| FR-RPT-04 Exports | P0 | M9 | ☐ | S-71 | | | |
| FR-RPT-05 KPI dashboard | P0 | M9 | ☐ | S-02 | | | |
| FR-RPT-06 Saved views | P1 | M9 | ☐ | S-72 | | | |
| FR-RPT-07 Schedules/alerts | P2 | later | ☐ | S-72 | | | |
| FR-RPT-08 Data health | P1 | M9 | ☐ | S-81 | | | |

## Audit findings on the legacy barcode app (fill in during M0/M4)
| ID | Status | Notes |
|---|---|---|
| A-01..A-16 | ✔ | Verified A-01..A-14 + 2 new findings in docs/appendix/C_barcode_audit.md |

## Sync-check history
| Date | Milestone | Gaps | Drift | Conflicts | Resolved? |
|---|---|---|---|---|---|
