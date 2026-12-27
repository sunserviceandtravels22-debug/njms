# Narayan Jewellers Management System (NJMS) — Full Application Context

> **Last Updated:** 2026-12-27T17:07:03Z  
> **Purpose of this file:** A complete, codebase-accurate technical and functional overview of the NJMS web application (`njms/`). Share or attach this file when explaining the app to an AI assistant or asking for architectural, bug-fix, UX, or feature suggestions.

---

## 1. Executive Summary

**NJMS (Narayan Jewellers Management System)** is a full-stack, mobile-first jewellery showroom, bullion accounting, and pawnbroking (**Girvi**) enterprise web application tailored for Indian Sarafa & jewellery operations.

- **Scale of codebase (verified):**
  - **44** App Router pages (`src/app/**/page.tsx`)
  - **151** API route handlers (`src/app/api/**/route.ts`)
  - **102** Prisma models & **37** enums (`prisma/schema.prisma`)
  - **25** Vitest test files (**108** passing unit tests)
  - Strict TypeScript typechecking (`npx tsc --noEmit` passing; `typescript.ignoreBuildErrors: false` in `next.config.mjs`)
- **Navigation Architecture (`src/components/shell/AppShell.tsx`):**
  - Reconstructed to the **11-item Main Menu** (`Home`, `Customers`, `Girvi`, `Vendor Girvi`, `Sales & Udhari`, `Orders`, `Stock & Metal`, `Cash & Bank`, `Accounts`, `Reports`, `Settings`) with persistent EN / हिंदी toggle (`localStorage` + `njms-lang-changed`), role-based visibility (`OWNER`, `MANAGER`, `STAFF`, `ACCOUNTANT` from `getSessionUser()`), and `DESIGN-airtable.md` editorial tokens (`globals.css` / `tailwind.config.ts`).

---

## 2. Tech Stack & Runtime Architecture

| Layer | Technology |
|---|---|
| **Framework** | Next.js `14.2.x` (App Router, `output: 'standalone'`) |
| **Frontend** | React `18.3`, TypeScript `5.6`, Tailwind CSS `3.4`, Lucide Icons, Recharts |
| **State & Offline** | Zustand `4.5`, Dexie `4.0` (IndexedDB drafts & offline support) |
| **Backend & ORM** | Next.js Route Handlers + Prisma `5.19` + MySQL / MariaDB |
| **Auth & Security** | Custom DB-backed `Session` cookie (`njms_session`), `bcryptjs` + PIN pepper (`PinGate`), TOTP (`otplib`), Edge `middleware.ts`, Role-Based Access Control (`src/server/permissions.ts`) |
| **Exports & Labels** | `jsbarcode`, `qrcode`, `jspdf`, `exceljs`, `jszip`, `file-saver` |
| **Testing** | Vitest `2.1` (`npm test`) |
| **Deployment** | Hostinger Managed Node.js (`server.js` entrypoint loading `.env` + `.next/standalone/server.js`) |

### Key Engineering Conventions (`AGENTS.md` & `src/domain/*`)
- **Layering:** `src/app/api/**` → `src/server/services/**` → `src/domain/**` (pure functions, zero I/O).
- **Precision Arithmetic (No Float Money/Weight Storage):**
  - Money stored as integer **paise** (`BigInt`, ₹1 = 100 paise) via `src/domain/money.ts`.
  - Weight stored as integer **milligrams** (`Int`/`BigInt`, 1g = 1000 mg) via `src/domain/weight.ts`.
  - Rates/margins stored as **basis points (bp)** or **parts-per-thousand (ppt)**.
- **JSON BigInt Safety:** Global `BigInt.prototype.toJSON` + `src/lib/json.ts` (`safeJsonResponse`).
- **Auditability:**
  - Append-only financial & metal ledgers (`Payment`, `CashTxn`, `MetalLedgerEntry`, `GlJournal`, `GirviInterestLedger`).
  - SHA-256 cryptographic hash-chained `ActivityLog` (`src/server/services/activityLog.ts`) + legacy `AuditLog` shim (`src/server/audit.ts`).
- **Roles (`Role` enum):** `OWNER`, `MANAGER`, `STAFF`, `ACCOUNTANT` enforced via `assertCapability` (`src/server/permissions.ts`) and `PinGate` (`src/server/auth/pinGate.ts`).

---

## 3. Repository & Directory Map

```text
njms/
├── prisma/
│   ├── schema.prisma              # 102 models, 37 enums (MySQL/MariaDB)
│   ├── seed.ts                    # Initial owner, fund accounts, locations, categories
│   └── migrations/                # Prisma migrations
├── docs/                          # PRDs (01_PRD, 02_DESIGN, 03_TECH, 00_PROGRESS, plans, appendices)
├── scripts/                       # db-check.mjs, migrate-deploy.mjs, verify-deploy.mjs
├── server.js                      # Production Hostinger launcher & BigInt polyfill
├── next.config.mjs                # Standalone build config (strict TypeScript checks enabled; eslint ignoreDuringBuilds still true)
└── src/
    ├── env.ts                     # Zod env schema
    ├── middleware.ts              # Edge cookie gate returning 401 JSON for /api/* and redirecting unauthenticated pages to /login
    ├── messages/                  # en.json, hi.json (English / Hindi dictionaries)
    ├── domain/                    # Pure business logic & Vitest unit tests
    │   ├── accounting/            # openingBalance.ts (trial balance & opening entry validation)
    │   ├── money.ts               # Paise conversion, GST, making charges, rounding
    │   ├── weight.ts              # Grams ↔ mg, net weight helpers
    │   ├── rateStamp.ts           # Snapshot version selection, staleness, jump bp checks
    │   ├── touchCalc.ts           # Karigar/wholesaler touch & wastage formulas
    │   ├── inventoryCalc.ts       # Cost/market valuation & pack variance
    │   ├── memoConvert.ts         # Memo-in approval to inventory conversion
    │   ├── selection.ts           # MultiSelectList range & invert helpers
    │   ├── alertRules.ts          # Alert evaluation rules
    │   ├── girvi/
    │   │   ├── girviValuation.ts  # Weight × Purity % (−Impurity %) × Rate → 25% / 50% Security formula
    │   │   └── releaseCheck.ts    # Partial ornament release LTV check
    │   ├── interest/
    │   │   ├── girviInterest.ts   # Simple, yearly compound (Chakravriddhi), monthly compound, day rules
    │   │   ├── creditInterest.ts  # Udhaar interest calculation
    │   │   └── projection.ts      # Interest projections
    │   ├── calculators/
    │   │   ├── lendingAdvisor.ts  # Safe loan suggestions with optional interest cushion
    │   │   └── redemptionAdvisor.ts # Inclusive-both day counting & settlement breakdown
    │   ├── sales/
    │   │   ├── sarafaSaleCalc.ts  # Line item, GST mode, tender split calculations
    │   │   └── dualSequence.ts    # Invoice numbering sequences
    │   ├── oldgold/valuation.ts   # Old gold/silver melt & purity valuation
    │   ├── cash/balanceChain.ts   # Gap-free daily cashbook balance chain
    │   ├── repledge/              # Financier re-pledge interest & row figures
    │   ├── purchase/lotCalculator.ts # Purchase lots & rate-open Bhao Katna
    │   ├── inventory/             # bhaoKatna.ts, scaleVerify.ts
    │   └── transliteration/hindiEngine.ts
    ├── server/
    │   ├── db.ts                  # PrismaClient singleton + Hostinger fallback resolver
    │   ├── auth.ts                # Session cookie, bcrypt PIN, TOTP
    │   ├── permissions.ts         # RBAC capability matrix
    │   ├── audit.ts               # Audit write helper
    │   ├── idempotency.ts         # Idempotency-Key guard
    │   ├── analytics/pureMetalBalanceService.ts
    │   ├── backup/localBackupService.ts
    │   ├── export/excelService.ts
    │   ├── jobs/                  # auditIntegrityCheck, exceptionScanner, invariantCheck
    │   └── services/              # dailyRates, rateSnapshot, postingRules, glPosting, periodLock,
    │                              # activityLog, alertService, approvalService, complianceEngine,
    │                              # girviCompliance, hedgeDesk, hallmarkService, inventoryService,
    │                              # jewelleryTaxonomy, memoIn, metalMasterService, touchSchedule,
    │                              # settlementQueue, vendorMetalService
    ├── lib/                       # Client/shared helpers (barcode, customer resolver, drafts, fileStorage, json, reports)
    ├── components/                # UI modules (shell, girvi, calculators, customers, sales, common, ui, etc.)
    └── app/
        ├── (auth)/login/page.tsx
        ├── (app)/...              # Authenticated showroom pages
        └── api/...                # REST API v1 + cron + health endpoints
```

---

## 4. Complete Feature & Route Inventory

### A. Frontend Pages (`src/app/(app)/**`)
- **Core & Dashboard:** `/dashboard`, `/daily-close` (`HOM-04`), `/search`, `/alerts`, `/exceptions`, `/drafts`, `/settings`, `/settings/opening-balances` (`SET-03`), `/settings/templates` (`SET-04`)
- **POS & Sales:** `/sales/pos` (canonical `SAL-01` + `SAL-04` Estimates), `/pos` (redirects to `/sales/pos`), `/pos/history`, `/sales`, `/old-gold`, `/orders/custom`, `/credit`
- **Customers:** `/customers`, `/customers/merge`
- **Girvi, Custody & Re-pledge:** `/girvi`, `/girvi/[id]/liquidate`, `/custody`, `/repledge` (Vendor Girvi + `VND-04` Waiting Queue + `VND-06` Return Verification + `VND-07` Margin Report)
- **Inventory & Wholesaler:** `/inventory`, `/inventory/dashboard`, `/inventory/new`, `/inventory/sku`, `/inventory/bulk-ingestion`, `/inventory/hallmark`, `/inventory/jangad`, `/inventory/metal-command`, `/barcode`, `/memo-in`, `/memo-in/receive`, `/memo-in/[id]`, `/settlement-queue`, `/touch-schedules`
- **Finance, Accounts, Reports & Audit:** `/cashbook` (with UPI/Card Settlement & Cheque Register), `/accounts`, `/analytics`, `/analytics/pure-metal`, `/reports`, `/audit-log`

### B. API Surface (`src/app/api/**`)
- **Health & Cron:** `/api/health`, `/api/health/db`, `/api/cron/{alerts,audit-integrity-check,compliance-close,data-health,exception-scan,invariant-check,verify-log-chain}`
- **Auth & Core:** `/api/v1/auth/{login,logout,me,pin/verify}`, `/api/v1/{dashboard,daily-close,settings,search,selections,files/upload,files/[filename]}`
- **Rates:** `/api/v1/rates` (GET/POST daily rates + summary), `/api/v1/rates/benchmark` (POST 24K/22K/18K derivation + RateSnapshot), `/api/v1/rates/net-position`, `/api/v1/rate-snapshots`, `/api/v1/rate-snapshots/[id]`
- **Girvi:** `/api/v1/girvi`, `/api/v1/girvi/delivery-queue`, `/api/v1/girvi/[id]`, `/api/v1/girvi/[id]/{calculate-interest,part-payment,part-release,redeem,handover,tranche,special-claim,print-log,waive-interest,notices,liquidate}`
- **Vendor Girvi (Re-pledge) & Custody:** `/api/v1/repledge`, `/api/v1/repledge/{form-search,substitute,waiting-queue,verify-return,[id]/settle}`, `/api/v1/locations`, `/api/v1/locations/[id]`, `/api/v1/custody/move`
- **POS & Sales:** `/api/v1/sales`, `/api/v1/sales/{pos,estimates,history}`, `/api/v1/sales/[id]/{invoice,replace,return,void}`, `/api/v1/old-gold`, `/api/v1/old-gold/{batch,refinery-lots,refinery-lots/[id]/settle}`
- **Customers & Credit:** `/api/v1/customers`, `/api/v1/customers/{check-duplicate,merge,resolve}`, `/api/v1/customers/[id]/{consent,exposure,metal-credit,report}`, `/api/v1/credit`, `/api/v1/credit/{promissory,[id]/part-payment,[id]/statement,[id]/confirm-balance,[id]/write-off}`, `/api/v1/crm/call-log`, `/api/v1/communications/send`
- **Inventory & Wholesaler:** `/api/v1/inventory`, `/api/v1/inventory/{dashboard,sku,bulk-ingestion,hallmark,scale-verify,metal-command}`, `/api/v1/inventory/jangad`, `/api/v1/inventory/jangad/[id]/{default,reconcile}`, `/api/v1/memo-in`, `/api/v1/memo-in/[id]/lines/[lineId]/{convert,hold,loss,return}`, `/api/v1/settlement-queue`, `/api/v1/settlement-queue/settle`, `/api/v1/touch-schedules`, `/api/v1/purchase-lots`, `/api/v1/vendors/[id]/memo-register`, `/api/v1/taxonomy/jewellery`
- **Custom Orders & Metal Position:** `/api/v1/orders/custom`, `/api/v1/orders/custom/[id]/{cancel,deliver-to-sale,job-card,reconcile-karigar}`, `/api/v1/orders/karigar/[id]/reconcile`, `/api/v1/metal-master`, `/api/v1/metal-position`, `/api/v1/metal-close/{today,weigh}`
- **Finance, Accounting, Reports & Audit:** `/api/v1/accounting/{opening-balances,vouchers}`, `/api/v1/cashbook`, `/api/v1/cashbook/reconcile`, `/api/v1/cash-txns`, `/api/v1/cash-txns/{categories,[id],[id]/cancel}`, `/api/v1/reports/{.,gst-working,pl-statement,seed-accounts,trial-balance}`, `/api/v1/analytics/{pure-metal-balance,query}`, `/api/v1/alerts`, `/api/v1/alerts/{sync,[id]/ack,[id]/resolve,[id]/snooze}`, `/api/v1/exceptions`, `/api/v1/exceptions/scan`, `/api/v1/activity`, `/api/v1/activity/{verify-chain,[entityType]/[entityId]}`, `/api/v1/audit-log`, `/api/v1/audit/verify`, `/api/v1/backup/{eod-archive,status}`, `/api/v1/export/excel/{inventory,sales}`, `/api/v1/sync/offline-queue` (disabled `501`), `/api/v1/migration/customers`

---

## 5. Deep Dive: Recently Updated Girvi & Dashboard Rate Sync

The **Girvi** module was recently rebuilt around an explicit Sarafa pure-metal and security valuation workflow synced with live Dashboard bullion rates:

1. **Dashboard Rate Sync (`src/server/services/dailyRates.ts` + `/api/v1/rates`):**
   - Dashboard (`src/app/(app)/dashboard/page.tsx`), Header Ticker (`BullionRateTickerModal.tsx`), and Girvi (`src/app/(app)/girvi/page.tsx`) all read/write `DailyRate` + `RateSnapshot` and broadcast the browser event `njms-rates-updated`.
2. **Exact Girvi Valuation Formula (`src/domain/girvi/girviValuation.ts`):**
   - Step 1: `Net Weight = max(0, Gross Weight − Stone Deduction)`
   - Step 2: `Actual Pure Metal = Net Weight × (Purity % / 100)` (synchronized with `Minus Impurity % = 100 − Purity %`)
   - Step 3: `Full Metal Value = Actual Pure Metal × Dashboard Fine Rate (24K Gold or 999 Silver ₹/g)`
   - Step 4: Security Haircut:
     - **25% Security Value (`−25%` / 75% LTV):** `Full Metal Value × 0.75` (e.g., `10g` Gold at `75%` = `7.5g` × `₹13,000/g` = `₹97,500` → `−25%` = **`₹73,125`**)
     - **50% Security Value (`−50%` / 50% LTV):** `Full Metal Value × 0.50` (`₹97,500` → `−50%` = **`₹48,750`**)
3. **UI Integration:**
   - **Standalone `GirviQuickCalculator`** on `/girvi` with 1-click **"Create Girvi Loan"** pre-fill.
   - **New Girvi Loan Wizard** with per-ornament `GOLD`/`SILVER` toggle, linked `Present %` / `Minus %` inputs, auto-computed `valuationRupees`, and `LendingAdvisorCard` with LTV health meter and optional interest cushion.
   - **`Girvi360Modal` & Loan List** showing live metal value at today's rate, pure metal weight (`Au`/`Ag`), `−25%` & `−50%` caps, and LTV %.

---

## 6. Completed Reconstruction Steps (Steps 1–8) & Remaining Operational Actions

### Completed in Steps 1–8
1. **Security & Offline Safety:** Removed hardcoded DB URLs/passwords and default fallback secrets from `server.js`, `src/server/db.ts`, `src/env.ts`, `scripts/db-check.mjs`, and `.env.example`. Disabled the unsafe `offline-queue` stub (returns `501` and marks queued items `CONFLICT` instead of pretending they saved).
2. **All TypeScript Errors Fixed & Strict Build Enabled:** Resolved all `tsc --noEmit` errors across API routes, services, and jobs; fixed `GlJournal.journalNo` auto-numbering in `src/server/services/glPosting.ts`; set `typescript.ignoreBuildErrors: false` in `next.config.mjs`.
3. **DESIGN-airtable Tokens, 11-Item Main Menu & Global Search (`HOM-02`):** Applied `DESIGN-airtable.md` color/border/type tokens in `globals.css` & `tailwind.config.ts`; rebuilt `AppShell.tsx` to the 11-item menu with real session role/user (`(app)/layout.tsx`) and persistent EN/हिंदी toggle; upgraded `/api/v1/search` & `GlobalSearchModal.tsx` to show Customer, Girvi (with live Locker / With Vendor / Delivered status), Vendor Lots, Bills, Stock/HUID, Custom Orders, and Cashbook.
4. **M4 Unified POS (`SAL-01`) & Estimates (`SAL-04`):** Consolidated onto `/sales/pos` (`/pos` redirects), synced `/api/v1/rates` + `njms-rates-updated`, added non-posting Estimates (`/api/v1/sales/estimates`) with 1-click POS bill conversion, GST tax/Bill of Supply series selection, HUID check support, and full GL posting.
5. **M1 Opening Balances (`SET-03`) & M12 Accounting (`ACC-01..04`):** Built `src/domain/accounting/openingBalance.ts`, `src/server/services/periodLock.ts`, `/api/v1/accounting/opening-balances`, `/api/v1/accounting/vouchers`, `/settings/opening-balances`, and `/accounts`.
6. **M2 Girvi Core, Top-up/Renewal, Claims, Compliance & Bilingual Prints:** Hardened `girvi/route.ts`, `redeem`, `part-payment`, `part-release`, `waive-interest` (Owner PIN), and `liquidate` (GL accounts `1006`/`2008`/`3003`); added compliance hardening (`girviCompliance.ts`, `complianceEngine.ts`); blocked release while ornaments are with a vendor; built `/api/v1/girvi/[id]/tranche`, `/api/v1/girvi/[id]/special-claim`, `/api/v1/girvi/[id]/print-log`, and bilingual `A5` (2-copy) / `80mm` `GirviPrintTemplates.tsx`.
7. **M3/M15 Vendor Girvi & Waiting Queue:** Renamed UI/terminology to Vendor Girvi across `/repledge`; enforced Indian Contract Act `s.179` check (`vendorLoan <= customerDues`); posted balanced GL entries; built `/api/v1/repledge/waiting-queue` (8-stage board + "One-Trip Vendor Pickup" grouping) and `/api/v1/repledge/verify-return` (seal + scale weight check before unlocking customer waapsi).
8. **M5 Udhari, M7 Old Gold, M11 Cashbook Reconciliation & M13/M14 Checklist/Templates:** Added Limitation Act 3-year expiry + balance confirmation + Owner-PIN write-off on `/credit`; added Income-tax `s.36(4)` ₹10k cash cap + under-18/ownership checks + melt hold lock on `/old-gold`; added UPI/Card settlement + NI Act `s.138` Cheque Register on `/cashbook` (`/api/v1/cashbook/reconcile`); built `HOM-04` Opening & Closing Checklist (`/daily-close` + `/api/v1/daily-close`) and `SET-04` Print & WhatsApp Templates (`/settings/templates`).
9. **Auth Cookie, Middleware, Settings Batch & Customer Selector Fixes:**
   - **Protocol-aware session cookies & expired-session handling:** Updated `createSession()` (`src/server/auth.ts`) and `POST /api/v1/auth/login` to set the cookie `Secure` flag based on incoming HTTPS (`x-forwarded-proto` / `request.url`, overridable with `COOKIE_SECURE=false`) so HTTP/LAN production servers do not drop session cookies; updated `src/middleware.ts` to return `401` JSON on unauthenticated `/api/` requests instead of redirecting to `/login`; updated `src/app/(app)/layout.tsx` to `redirect('/login')` when DB session validation returns `null`.
   - **Nested form & batch settings fixes:** Converted the inline customer creation panel in `src/components/customers/CustomerOmniSelector.tsx` from a nested `<form>` to a `<div>` with an explicit `type="button"` handler (`handleCreateNewCustomer`) so inline customer enrollment works inside parent Girvi/POS forms; enhanced `GET`/`PUT /api/v1/settings` with `{ ok, data }` envelopes and `{ updates: { ... } }` batch setting upserts with per-key audit logging; synced the Hostinger MariaDB schema via `prisma db push` (adding `Customer.pan` and GL/Compliance/Girvi tables).
10. **Prisma Transaction Timeout, Cashbook FlowKind & Live HTTP Verification:**
   - **GL & DB transaction timeouts (`src/server/services/glPosting.ts`, `src/server/db.ts`):** Replaced sequential per-account `upsert` loop in `GlPostingService.ensureChartOfAccounts()` with a single `findMany` + `createMany({ skipDuplicates: true })` batch check cached via `coaReady`, and increased Prisma `transactionOptions` in `src/server/db.ts` to `{ maxWait: 10000, timeout: 30000 }`.
   - **Cashbook `FlowKind` validation (`src/app/api/v1/cash-txns/route.ts`):** Replaced the invalid `'OPERATIONAL'` default with validated `FlowKind` fallback (`FlowKind.OTHER_INCOME` for `IN` or `FlowKind.EXPENSE` for `OUT`).
   - **Live DB verification:** Verified live HTTP saves for Customer, Girvi, Cashbook, Inventory, Settings, Old Gold, and POS Sale against the synced Hostinger MariaDB.

### Known Tech Debt & External Actions Still Required
- **ESLint during builds:** `eslint.ignoreDuringBuilds: true` is still enabled in `next.config.mjs`.
- **Offline sync replay:** `src/app/api/v1/sync/offline-queue/route.ts` intentionally returns `501` and marks queued items `CONFLICT` until a full idempotent replay dispatcher is implemented.
- **Operations & Compliance:** Rotate Hostinger DB password in `.env` + hosting panel, confirm DB/backups are physically in India, and confirm CA/Lawyer answers (girvi interest convention, GST registration type, UP post-repeal rules).

---

## 7. Good Questions to Ask Another AI Using This Context

- *"Based on `APP_CONTEXT.md`, help me resolve remaining ESLint warnings so we can set `eslint.ignoreDuringBuilds: false` in `next.config.mjs`."*
- *"Design a real idempotent replay dispatcher for `src/app/api/v1/sync/offline-queue/route.ts` so offline POS/Girvi transactions commit cleanly to Prisma."*
- *"Add integration/E2E tests covering the M2–M14 workflows (Girvi tranches/claims, Vendor Girvi verify-return, POS estimates + GL posting, Cashbook reconciliation, Daily Close)."*
- *"Review our Girvi + Vendor Girvi + Custody flow and suggest UX improvements for faster counter operations on mobile (360px) and desktop."*
- *"Give me a production security & Hostinger hardening checklist covering `env.ts`, `db.ts`, `server.js`, `middleware.ts`, and cron endpoints."*
