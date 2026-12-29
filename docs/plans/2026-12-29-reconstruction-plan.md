# NJMS Reconstruction Plan (draft for approval)

29 December 2026. Plan only: no app code and no data has been changed.

Based on your two documents ("Inventory and Sales: Reconstruction Plan" and "Master Reconstruction Prompt", kept in your Downloads folder), your request, and a reading of the code at commit `058f141`. Those two documents stay the detailed rule book; this file says what the app does today, what is wrong, and in which order to fix it.

**How far the check went:** code was read, not used screen by screen. Live data, the Hostinger server, printing and mobile layout were not checked. "BUILT" means code exists, not that it works.

**Owner's rules (section 27) override anything else here and in your two documents:** no limit on money received or paid, the app enforces no legal rules, and GST can be switched on, off and changed.

## 1. Fix first (money or data can be lost)

| # | Problem found | Where (under `src/`) | Fix |
|---|---|---|---|
| U1 | The audit log can be erased, fully or line by line, by an Owner login. | `app/api/v1/audit-log/route.ts` (DELETE) | Remove delete. Log stays append-only. |
| U2 | Backup holds only 13 tables (re-pledge, girvi tranches, settings, accounts, memo-in and users are not in it), is written on the same server, and uses a built-in password if `BACKUP_SECRET` is not set. No restore exists. | `server/backup/localBackupService.ts` | Section 14. |
| U3 | The backup screen says replication is "ACTIVE" as fixed text. | `app/api/v1/backup/status/route.ts` | Show only measured facts. |
| U4 | Part payment on girvi: interest already paid is not deducted when interest is calculated again. On your test case (₹50,000 at 2%, ₹10,000 paid at 3 months) the total at 6 months comes to ₹48,160 instead of ₹45,580, because the reduced principal ₹43,000 is charged again from the pledge date. | `app/api/v1/girvi/[id]/calculate-interest/route.ts`, `part-payment/route.ts`. Engine figure was run; the missing deduction was read. | Section 7. **Check live loans with part payments before taking more money on them.** |
| U5 | Girvi payment and release trust the interest figure sent by the screen. A release with ₹0 interest is accepted. | `girvi/[id]/part-payment`, `redeem` | Server calculates; a lower figure needs a waiver with reason and PIN. |
| U6 | The sale screen's save does not check the item is still in stock, so a sold piece can be sold again. | `app/api/v1/sales/pos/route.ts` | Check and lock inside the same transaction. |
| U7 | A double click or retry saves twice: the duplicate key is made by the server from the clock, and no route uses `server/idempotency.ts`. | sales routes and others | Screen sends one key per attempt; server enforces it. |
| U8 | Cancel sale only changes the sale and item status. Money, udhari, old gold, accounts and metal ledger stay. Return posts a refund but no accounts entry. | `sales/[id]/void`, `return`, `replace` | One reversal service (section 3). |
| U9 | Vendor girvi screen sends no amount, so the app sets it to 75% of the customer loan. | `app/(app)/repledge/page.tsx`, `api/v1/repledge/route.ts` | Section 8. |
| U10 | The vendor amount saved can differ from the amounts recorded against each packet. | `api/v1/repledge/route.ts` | Make the packet split add up to the amount you enter. |
| U11 | A cash-limit flag sits in the girvi code, fixed to off and unused. | girvi create, part payment, redeem | Delete it (no limits, section 27). |
| U12 | Only 8 of 155 API routes use the permission matrix. | `server/permissions.ts` | Already being handled in the separate authorization audit. |
| U13 | Merging two customers moves only their sales, then deletes the second profile. Its girvi, udhari or other records make the merge fail or lose their link. | `api/v1/customers/merge/route.ts` | Move every linked record; keep the old profile as "merged". |
| U14 | Jangad "convert to sale" marks the piece sold with no bill and no money. A jangad deposit does not reach the cashbook. A defaulted jangad records nothing owed. | `api/v1/inventory/jangad/*` | Section 31. |
| U15 | Closing the day does not lock it, takes the book cash figure from the screen, and between midnight and 5:30 am files it under the previous date. | `api/v1/daily-close/route.ts` | Section 31. |
| U16 | Order advance, refund and delivery move money but post no accounts entry; delivery always marks the bill as GST. | `api/v1/orders/custom/*` | Section 30. |

## 2. Gap list (audit result so far)

| Module | State | What is there | What is missing or wrong |
|---|---|---|---|
| Sales | PARTIAL | POS, history, estimates, return, replace, invoice view | U6-U8; two separate save paths (`sales` and `sales/pos`) |
| Inventory | PARTIAL | Item master, SKU, lot quantity, HUID batches, audit cycle, dashboard | No stock movement ledger: stock is edited on the item row |
| Old metal | PARTIAL | Purchase voucher, refinery lots | Partial-piece fields, batch profit/loss UNVERIFIED |
| Memo-in | PARTIAL | Receive, hold, sell, return, loss, touch schedule, settlement queue | No accounts entries in the memo service; report filter Owned/Memo/All UNVERIFIED |
| Udhari | PARTIAL | Credit, part payment, interest engine, write-off, statement | Part payment posts no accounts entry; no single party ledger; metal udhari only partly |
| Girvi | PARTIAL | Create, tranches, top-up, renewal, part release, redeem, notices, auction, print | U4, U5, U11 |
| Vendor girvi | PARTIAL | Lots, waiting queue, settlement, substitute, spread figure | U9, U10; no ratio meter; no full list view |
| Cash and accounts | PARTIAL | Cashbook, vouchers, trial balance, P&L, GST working, day close | Accounts not posted by quick sale, cancel, return, replace, udhari, manual cash entry, orders |
| Customer 360 | PARTIAL | Pop-up with 7 tabs | No full page, timeline or net position |
| Reports | PARTIAL | 6 tabs, Excel export, 2 charts | Most of your report list; drill-down |
| Documents | PARTIAL | Girvi prints, invoice viewer, browser print | No template editor, saved snapshot or reprint mark |
| Settings | PARTIAL | About a dozen keys | LTV, interest, vendor %, GST and limits are fixed in code |
| Backup | PARTIAL | See U2 | Restore, off-site copy, alerts |
| Roles and branches | PARTIAL / MISSING | 4+ roles, PIN | No branch field anywhere: franchise is MISSING |
| Tests | PARTIAL | 26 test files, mostly formulas | No save/cancel tests on a real database, no screen tests |

**Manual test for each module** (run on a test copy, never live): use section 11 of the sales document for stock and sales; section 17 of the master prompt for interest, cancel, trial balance, permissions and restore.

`docs/00_PROGRESS.md` shows M3 to M10 as not started. Code exists for all of them. They should be marked "in progress", not done, until the tests pass.

## 3. One posting engine (how modules talk)

Every save goes through one service in one database transaction:

`screen -> API (login, permission, check input, duplicate key) -> posting service -> stock + packet + cash/bank + party ledger + accounts + tax + audit log`

Rules:
1. Ledgers are add-only: stock movement, metal, party, cash, accounts, audit. Balances are totals of entries.
2. Cancel = the same service writing opposite entries, linked to the original, with reason and approver.
3. Every entry stores its source (type and id), so every screen line opens its document.
4. Dashboard, reports and Customer 360 only read these ledgers.
5. Each document saves a snapshot: rates, tax, terms, template version.

The event table in section 3 of the master prompt is the specification. New tables needed: **StockMovement**, **PartyLedgerEntry**, **DocumentSnapshot**. Old data gets opening entries; nothing old is deleted.

## 4. Inventory, sales, invoicing and old metal

Follow the sales document. Changes to the current app:

1. Stock: every change writes a StockMovement (the 9 entry types). The item row keeps only a running figure that can be rebuilt from movements.
2. Lot and tag stock chosen per category. Block negative stock and "0 pieces with grams left".
3. One sale save path. Retire the second one.
4. Bill order: metal + charges - discount = taxable; GST; round off; less old gold and advance; payment lines (cash, UPI, bank, card, cheque pending/bounced, old gold, advance, udhari).
5. Invoice types: tax invoice, estimate (changes nothing), advance receipt, credit note, old metal voucher. Numbers unbroken per branch, type and financial year.
6. Old metal: its own stock. Add weight received / taken / returned for partial pieces. Refining batch: expected fine, received, loss, profit or loss.

## 5. Wholesaler memo-in

| Event | Stock list | Accounts | Turnover and reports |
|---|---|---|---|
| Receive | Listed with a **Memo** label, wholesaler and due-back date | Memo register only; no purchase, no payable | Excluded from purchases, owned stock value and turnover |
| Sell | Goes out | Sale entry, and purchase + payable to wholesaler, together | Full sale value in turnover; cost in cost of goods |
| Return | Goes out | None | No effect |
| Keep (buy) | Becomes Owned | Purchase + payable | In purchases, not sales |
| Lost or damaged | Out with reason | Payable + loss | Shown as loss |

Stock screens and reports get a switch: Owned / Memo / All, with separate totals. Wholesaler statement: received, sold, returned, held, payable. Alert before due-back date. Your CA to confirm the GST time limit for goods on approval and any commission billing.

## 6. Udhari and credit ledger

- One ledger per person: every debit, credit, running balance, source link.
- Money and metal (fine grams) stay separate; converting needs a settlement voucher with the rate.
- Payment goes to the oldest due, or to bills you pick. Extra becomes advance.
- Credit limit (shown for information, never blocks), due date, promise date, ageing 0-30 / 31-60 / 61-90 / 90+, WhatsApp click-to-chat reminders.
- Udhari, advance and old metal credit are shown together but set off only by a voucher you confirm.

## 7. Interest and girvi

**One engine** for girvi, vendor girvi and udhari. No screen or route does its own maths.

**Method:** a loan is a list of dated events (given, top-up, payment, waiver). The engine walks them in order:
1. Interest from the last event to this date on the principal then outstanding.
2. Add to unpaid interest (which earns no interest unless the terms say so).
3. Payment clears charges, then interest, then principal. Changing the order needs permission and a reason.
4. Top-up adds a tranche with its own date and rate. New money is never back-dated.

Formulas: simple `P x r x t`; compound `P x ((1+r)^n - 1)`; suggested loan `fine weight x rate x LTV`; release amount `principal + unpaid interest + charges - waiver`.

**Saved on each loan:** rate, simple or compound, compounding interval, day rule (days/30, full month, half-month slab, grace), minimum period, rounding.

**Loopholes to close and test:** repeat payment; back-dated payment before a later one; over-payment; zero-interest release; minimum month charged twice on tranches; top-up above LTV (warning only); release while the packet is with a vendor; editing a saved loan; deleted or cancelled payment; month-end and leap-year dates.

**Calculators:** (a) release: pick girvi and date, shows principal, interest, charges, paid, discount, amount to take; (b) simple vs compound side by side, month by month, with a chart, changing no loan; (c) part release: allowed only if remaining value covers dues.

**Settings hold** your interest rates and whether compounding is used, with no upper limit. The app currently defaults to yearly compounding: tell me what you want as the default.

## 8. Vendor girvi (re-pledge)

**Entry:** pick packets; app suggests from LTV; a manual box **Amount received from vendor** is the figure used everywhere. Plus deduction, fee, rate, due date, seal number. Edit freely before saving; after saving, correct by a dated entry with reason.

**Meter:** vendor amount / customer loan. Green up to 100%, red above; levels in Settings. The meter only informs and never blocks.

| Metric | Formula |
|---|---|
| Ratio | V / C |
| Customer LTV, Vendor LTV | C / today's value, V / today's value |
| Monthly spread | C x customer rate - V x vendor rate |
| Extra over customer loan | V - C |
| Days with vendor | today - re-pledge date |

**Decided:** any vendor amount can be saved. The present block on amounts above customer dues is removed.

**List:** tabs With us / With vendor / Waiting queue / All. One row per packet: photo, customer, both loans, both rates, meter, spread, dates, status. Opening a row shows items, photos, both ledgers and packet movement. Vendor totals on top. Releasing a customer whose packet is out creates a recall task.

## 9. Screens, Customer 360, suggestions

**Same layout everywhere:** search, summary cards, filters, list (cards on phone, table on PC), side panel.

**Girvi list:** packet, photo, customer, weight, principal, interest today, LTV, age, place, status; sort and saved filters; colour and word for status.

**Customer list:** search by name, mobile, village, packet or bill number; filters overdue, high dues, top buyers, inactive.

**Customer 360 (full page):** header (photo, KYC, tags, risk) -> money strip (girvi principal, interest today, udhari, advance, old metal credit, net) -> tabs Overview, Purchases, Girvi, Udhari, Old metal, Payments, Documents, Notes -> one timeline -> buttons New bill, Take payment, New girvi, Release calculator, Statement, Message.

**Suggestions** are rules, show their reason and never save by themselves: today's rate and last making charge at billing; safe amount and existing loans at new girvi; interest/principal split at payment; best vendor at re-pledge; low stock, old stock and memo due in inventory; overdue, cheques and backup on the dashboard.

## 10. Reports, dashboard, charts

One report engine: date, branch and other filters; totals with the formula shown; click a figure to open its entries; print, PDF, Excel.

| Group | Reports | Chart |
|---|---|---|
| Sales | Register, category, staff, payment mode, profit, discount | Trend line, category bars |
| Stock | Position, movement, ageing, memo, low stock | Grams by category and purity |
| Old metal | Purchase, batches, refining loss | Fine weight in and out |
| Girvi | Register, interest due and earned, overdue, LTV risk | Age bars, loan book trend |
| Vendor | Packets out, dues, spread, ratio | Vendor bars |
| Udhari | Ledger, ageing, collections | Ageing bars |
| Accounts | Day book, cash, bank, trial balance, P&L, balance sheet, GST | In and out bars |
| Control | Audit, cancellations, rate changes, backup health | Table |

**Turnover** = sales without GST, and interest income shown separately. Girvi principal, udhari given, vendor loans, advances and unsold memo goods are not turnover.

**Dashboard:** today's sales and grams, cash, bank, udhari given, GST, old gold in; stock by purity; overdue girvi, packets with vendor, memo due, last good backup.

## 11. Receipts and PDF

Documents: tax invoice, estimate, old metal voucher, advance, payment receipt, udhari acknowledgement, girvi slip, part payment, top-up, release, vendor challan, memo-in, memo return, credit note, statements. Fields per document: section 13 of the master prompt.

One template system: show/hide and order of fields, logo, terms, Hindi/English, A4/A5/thermal, preview. Legally required fields are locked. Reprint uses the saved snapshot and is marked Reprint.

## 12. Settings centre

Every change keeps old value, new value, user, time and effective date. Groups: Business; Rates; Girvi (suggested LTV by metal and purity, interest slabs, day rule, grace, notice); Vendor (vendors, rates, meter levels); GST (section 27); Sales (making, wastage, discount, rounding); Money (modes, accounts; no limits); Udhari; Documents; Security and backup.

First job: move the fixed values into Settings (75% vendor suggestion, 50% part-release LTV, 65% top-up figure, 35% margin figure, 1.5% default interest, 3% GST).

## 13. Speed and code health

- Split the very large screens (POS 1,800 lines, credit 1,700, girvi 1,400) into components.
- Paginate and index long lists; load PDF, Excel and scanner only when needed.
- Rates stored as whole basis points, not decimals (project rule).
- Add type check, lint, tests and database tests to every change.

## 14. Backup and restore

| Layer | What | How often | Where |
|---|---|---|---|
| 1 | Host automatic backup (check Hostinger retention) | Daily | Host |
| 2 | **Full SQL dump of every table** + photos, encrypted | Every few hours and at day close | **Pulled to your shop PC** by a Windows scheduled task |
| 3 | Copy to external drive, then unplug; rotate two | Daily or weekly | Drawer or safe |
| 4 | Copy to a separate cloud account that cannot overwrite | Nightly | Cloud |
| 5 | Excel/CSV and PDF registers, readable without the app | Daily girvi and udhari; monthly all | Shop PC |

Each backup carries date, schema version, row counts, money and gram totals and a checksum. Keep daily 30 days, monthly 12 months, yearly as your CA says. Password written in two safe places. Red dashboard alert if a backup fails or is older than a set time.

**Getting data back:** stop entries -> verify checksum -> restore into a **new empty** database -> run schema updates -> restore photos -> match counts, cash, bank, grams, packets, girvi and udhari totals -> owner approves -> switch. Re-enter later transactions from printed receipts. CSV import is only for migration (preview errors, all or nothing). Drill every month.

**To decide in Phase 0:** whether the shop PC pulls the dump through a secure app link (database stays closed to the internet, preferred) or connects to the database directly.

## 15. Security, roles, franchise

- Use the role table in section 14 of the master prompt (Owner, Manager, Counter, Girvi staff, Accountant), checked on the server.
- Two-step login for owner and manager, auto logout, device list, lockout.
- HTTPS, encrypted backups, secrets outside code, ID numbers masked, no user can edit the audit log.
- **Revoke the GitHub token** stored in the repository's remote address.
- **Franchise:** one central app and database; every record carries a branch; branch users see only theirs; you see all, set rules, approve and disable any user or branch. Stock and packet transfer needs send and receive confirmation. No offline double entry: view-only or numbered paper slip when internet fails.

## 16. Delete or merge (only after you approve each)

Second sale save path; `/pos` redirect page; two photo uploaders (`components/common`, `components/ui`); two database clients (`lib/db`, `server/db`); two storage helpers (`lib/storage`, `lib/fileStorage`); overlapping checks (`verify-log-chain` / `audit-integrity-check`, `invariant-check` / `data-health`); audit delete; fixed rates in code; typed-over stock figures. Each needs a usage check first.

## 17. Order of work

| Phase | Work | Done when |
|---|---|---|
| 0 | Full database dump now and prove a restore; revoke token; build test copy with dummy data | Restored totals match |
| 1 | Urgent fixes U1-U11, each with a test; list affected girvi loans | Your test cases pass |
| 2 | Settings centre, party, roles, approvals, audit | Permission tests pass |
| 2b | UI foundation: colours, type, buttons, tabs, dialogs, messages, responsive list (sections 20-25) | Checks in section 25 pass on the shared parts |
| 3 | Posting engine, cash, bank, accounts, cancel | Trial balance matches after every test |
| 4 | Inventory movements, one sale path, invoices | Sale tests in sales document pass |
| 5 | Old metal, memo-in, udhari ledger | Ledger tests pass |
| 6 | Interest engine, girvi, vendor girvi | Calculation tests pass |
| 7 | Customer 360, lists, suggestions, documents | Staff can use without help |
| 8 | Reports and dashboard | Every total traces to entries |
| 9 | Backup layers 3-5, alerts, drill | Monthly drill passes |
| 10 | Parallel run with paper books | 30 days in a row match |
| 11 | Franchise branches | One branch pilot passes |

One module at a time. Each step ends with: what changed, how you test it, what could break. Database changes only after a backup.

## 18. Project documents that must change first

The project rules say documents change before code. These conflict with your request:

1. `01_PRD.md` excludes multi-branch and full accounting. You now want franchise, and accounting already exists in code.
2. Cash limits, PAN blocks, rate caps and the s.179 rule are removed (section 27).
3. New tables and the posting engine must be added to `03_TECH.md`.
4. Settings, backup and report screens must be added to `02_DESIGN.md`.

## 19. Questions for you

1. Approve Phase 0 and Phase 1 first?
2. Are girvi part payments already being taken in the live app?
3. Which categories are lot stock and which tag stock?
4. Making charge: per gram, percent or fixed?
5. Old gold: tested purity and fine rate, or flat deduction?
6. Advance bookings: fixed rate or not?
7. Girvi day rule and compounding: what do you do at the counter today?
8. Should GST be on or off by default, and do you want to change it per bill?
9. Which database backup access does your Hostinger plan give?

## 20. What the screens look like today (read from code, not viewed)

| Finding | Count | Effect |
|---|---|---|
| Text set at 9-11 px | 680 places in 61 files | Hard to read; project rule says never below 12 |
| Fields with text under 16 px | about 250 (rough count) | iPhone zooms in when you tap them |
| Raw `<button>` vs the shared `Button` | 508 vs 5 uses | Sizes, colours and busy states differ screen to screen |
| Browser `alert()` pop-ups | 126 in 27 files | Blocks the screen; no undo, no detail |
| Screen-reader names (`aria-label`) | 4 | Icon buttons are silent |
| Pop-ups marked as dialogs | 0 (59 full-screen overlays) | Focus escapes behind the pop-up; keyboard users get lost |
| Keyboard focus ring (`focus-visible`) | none; only the shared button has a ring | Keyboard billing is hard to follow |
| Tables vs the card/table component | 19 tables, component used once | Phone layout is uneven; each needs checking |
| Route loading and error screens | 0 | Blank or crashed page on slow net |
| Colours written directly in screens | 268 hex codes and about 2,300 fixed colour classes | A theme or colour change cannot be done in one place |
| Dark theme | defined, no switch found | Unused |
| Fonts | named, none loaded | Looks different per device; Hindi depends on the device |

Contrast on white (4.5 needed for normal text): brand red 3.52, link blue 3.30, gold 3.19, green 3.77, mustard 2.25, soft grey 3.11. All fail for small text.

## 21. Responsiveness: one layout system for every device

| Width | Typical device | Navigation | Lists | Forms | Billing |
|---|---|---|---|---|---|
| 360-639 | Phone | Bottom bar (5) + More sheet | Cards | One column, sticky Save | Steps: customer, items, payment |
| 640-767 | Large phone | Same | Cards, two across | Short fields paired | Steps |
| 768-1023 | Tablet | Narrow icon rail | List + detail side by side | Two columns | Cart + summary |
| 1024-1439 | Shop PC | Sidebar | Tables | Two columns | Cart and payment side by side |
| 1440+ | Large screen | Sidebar | Tables, more columns | Width capped | Same, capped at 1440 |

**Shared building blocks** (screens use only these): `PageShell` (title, actions, filters), `DataList` (table on PC, card on phone from one column definition), `Sheet/Dialog` (bottom sheet on phone, centred on PC), `FormLayout` with sticky action bar, `Tabs`, `StatCard`, `ChartCard`.

**Rules:** no sideways page scroll; touch targets 44 px with 8 px gap; inputs 16 px; use `dvh` and safe areas; action bar stays above the keyboard; zoom never disabled; numbers use the number keypad; long Hindi names wrap.

**Screen by screen on a phone**

| Screen | Phone design |
|---|---|
| Billing | Scan box fixed on top; cart cards; total and **Take payment** fixed at bottom; payment as a sheet |
| Girvi list | Card: photo, name, packet, amount due today, colour-and-word status; swipe is only a shortcut |
| New girvi | 5 steps (customer, ornaments, weights and photos, terms, confirm), draft saved each step |
| Vendor girvi | Card with ratio meter; tap for both ledgers |
| Udhari | Person, total due, days late; Receive button on the card |
| Customer 360 | Header + money strip that collapses on scroll; scrolling tab row |
| Stock | Category cards with grams and pieces; filters in a sheet |
| Reports | Summary and chart first; rows as cards; export through the share sheet |
| Settings | Group list, then one group per page |

Order of conversion by daily use: billing, girvi list and new girvi, udhari, customer 360, stock, vendor girvi, the rest. Split each large screen as it is converted.

**Accessibility:** text size setting (Normal / Large / Extra large); 200% zoom without loss; every action by keyboard with a visible ring; labels tied to fields; errors read aloud; status always colour + icon + word; reduced-motion respected; Hindi/English everywhere; Noto Sans Devanagari bundled with the app.

## 22. Colour and visual design

Each area of the shop gets one colour, so you know where you are. Strong shade for text, buttons and active tab; pale tint for headers and cards. Every pair below passes 4.5 contrast on white and on its tint (computed).

| Area | Strong | Tint |
|---|---|---|
| Brand / main action | `#BE123C` | `#FFF1F2` |
| Sales | `#047857` | `#ECFDF5` |
| Girvi (gold) | `#92400E` | `#FFFBEB` |
| Vendor girvi | `#4338CA` | `#EEF2FF` |
| Customers | `#0F766E` | `#F0FDFA` |
| Udhari | `#9D174D` | `#FDF2F8` |
| Old metal | `#C2410C` | `#FFF7ED` |
| Stock | `#1D4ED8` | `#EFF6FF` |
| Memo-in | `#7E22CE` | `#FAF5FF` |
| Cash and accounts | `#3F6212` | `#F7FEE7` |
| Reports | `#155E75` | `#ECFEFF` |
| Settings | `#334155` | `#F8FAFC` |

Status is separate and fixed: paid/safe `#15803D`, due soon `#A16207`, overdue/blocked `#B91C1C`, information `#1D4ED8`, always with icon and word. Money received and money paid show + and - signs, not colour alone. Metal chips: gold and silver.

- **One source:** colours become named tokens; screens may not write hex or fixed colour classes (a lint check enforces it).
- **Type:** 12 px minimum, body 16, headings 20-28; tabular figures, right-aligned money, `₹1,11,240`.
- **Surfaces:** white cards on light grey page, one shadow level, 8 px fields, 12 px cards.
- **Charts:** fixed series order checked for colour blindness; labels on the chart; same colour means the same thing everywhere.
- **Themes:** light by default; dark switch only after every screen uses tokens (tints and strong shades need dark values).
- **Preview first:** before converting screens, I make a clickable sample of billing, girvi list and customer 360 in these colours for you to approve.

## 23. Tabs and buttons

**Tabs**
- One `Tabs` component. The chosen tab is kept in the address, so Back, refresh and shared links return to it.
- Switching keeps your filters, scroll place and half-typed form.
- Arrow keys move between tabs; on phones the row scrolls and the active tab stays visible.
- Counts on tabs (Waiting queue 3). Each tab loads its own data with a placeholder, not a blank page.

**Buttons** (one component, four kinds: main, second, quiet, danger)
- One main button per screen or sheet, same place each time.
- Label says the action: "Save bill", "Release girvi", never "OK".
- On press: immediately busy and locked until the server answers; one press makes one record (U7).
- Disabled buttons say why.
- Money or delete actions open a confirm sheet with the amount and the result; PIN where required.
- Add-only actions that are safe to undo show **Undo**; money entries are reversed with a reason instead.

## 24. Smooth working

| Need | What is built |
|---|---|
| Messages | One toast and banner system replaces all `alert()`/`confirm()` |
| Waiting | Skeleton placeholders; progress bar for PDF, Excel, backup |
| Errors | Plain words, what to do, **Retry**; typed data is never lost |
| Empty lists | Say what to do next, with the button |
| Weak internet | Offline banner; save is disabled or queued openly, never silently |
| Fresh figures | Data fetching with caching (TanStack Query, already named in the tech document): a payment updates dashboard, ledger and lists without reload |
| Drafts | Every long form autosaves and offers Resume |
| Search | One global search (name, mobile, village, packet, bill, tag) from any screen |
| Keyboard at counter | F2 new bill, F3 search, F4 take payment, F8 save, Esc close, Enter next field |
| Unsaved changes | Warn before leaving |
| Speed budget | First screen 3 s on 4G, screen change 1 s, scan to cart 0.3 s (from the PRD) |

New libraries (TanStack Query, Radix/shadcn, react-hook-form) need your yes, per project rules.

## 25. How we know it works

- Screenshots at 360, 390, 768, 1024 and 1440 for every converted screen.
- Automatic checks: no sideways scroll, targets 44 px, no text under 12 px, contrast and label scan.
- Keyboard-only run of: bill, new girvi, take payment, release.
- Real devices: one Android phone, one iPhone, the shop PC, scanner and printer.
- Staff test: a new person makes a bill and takes a girvi payment without help; note where they stop.
- Buttons: double-tap and slow-internet tests create one record.

**Documents to update before this work:** `02_DESIGN.md` still describes different fonts, navigation and colours from the app; it must be rewritten from sections 21-24. `DESIGN-airtable.md` describes a third style and should be retired or marked old.

**Questions:** which devices does the staff use (screen sizes)? Do you want the module colours as above, or a sample with two or three colour sets first? Is Hindi needed as the default for staff?

## 26. Resources: repos, libraries, tools, components, research

Nothing in this section is installed or newly downloaded. Each library needs your yes before it is added. Phase numbers are those of section 17.

### 26.1 Reference code already on your PC
`Downloads\files\njms-reference-repos\`: shadcn/ui (components), Serwist (offline app), react-pdf (PDF documents), prisma-examples (database transactions), zxing-js/browser (camera scanning), Noto Devanagari (Hindi font). Reading material only; the app gets libraries from npm.

### 26.2 Libraries to add, by phase

| Library | For | Licence | Phase |
|---|---|---|---|
| [ESLint](https://github.com/eslint/eslint), [Playwright](https://github.com/microsoft/playwright) | Lint and screen tests | MIT, Apache-2.0 | 0-1 |
| [testcontainers-node](https://github.com/testcontainers/testcontainers-node) | Save and cancel tests on a real MariaDB (needs Docker) | MIT | 1 |
| [rate-limiter-flexible](https://github.com/animir/node-rate-limiter-flexible) | Login lockout and rate limits | ISC | 2 |
| [pino](https://github.com/pinojs/pino) | Server logs without personal data | MIT | 2 |
| [Radix](https://github.com/radix-ui/primitives) with shadcn/ui | Dialogs, sheets, tabs, menus with keyboard support | MIT | 2b |
| [react-hook-form](https://github.com/react-hook-form/react-hook-form) + [resolvers](https://github.com/react-hook-form/resolvers) | Forms checked with zod | MIT | 2b |
| [TanStack Query](https://github.com/TanStack/query) | Screens refresh after a save | MIT | 2b |
| [TanStack Table](https://github.com/TanStack/table), [Virtual](https://github.com/TanStack/virtual) | Sorting, columns, long lists | MIT | 2b |
| [sonner](https://github.com/emilkowalski/sonner), [vaul](https://github.com/emilkowalski/vaul), [cmdk](https://github.com/dip/cmdk) | Messages, phone bottom sheet, search box | MIT | 2b |
| [next-intl](https://github.com/amannn/next-intl) | Hindi and English | MIT | 2b |
| [@axe-core/playwright](https://github.com/dequelabs/axe-core-npm) | Accessibility checks | MPL-2.0 | 2b |
| [react-day-picker](https://github.com/gpbl/react-day-picker) | Date ranges in reports | MIT | 8 |
| [react-pdf](https://github.com/diegomura/react-pdf) | Invoices and slips as files | MIT | 4 |
| [zxing-js/browser](https://github.com/zxing-js/browser) | Camera scan | MIT | 4 |
| [PapaParse](https://github.com/mholt/PapaParse) | CSV import with preview | MIT | 5 |
| [Serwist](https://github.com/serwist/serwist) | Installable app, offline screen | MIT | 7 |

Not in the project documents yet (need adding to `03_TECH.md`): testcontainers, rate-limiter, pino, TanStack Table and Virtual, sonner, vaul, cmdk, axe, react-day-picker.

### 26.3 Code to study, not to copy

| Project | Learn from it | Licence warning |
|---|---|---|
| [Apache Fineract](https://github.com/apache/fineract) | Loan schedules, part payments, allocation order, interest tests | Apache-2.0 |
| [Formance Ledger](https://github.com/formancehq/ledger) | Add-only money ledger, reversals, duplicate keys | MIT |
| [ERPNext](https://github.com/frappe/erpnext) | Stock ledger, serial and batch stock, accounting reports | GPL-3.0: ideas only, never copy code |
| [Beancount](https://github.com/beancount/beancount) | Double-entry rules, balance checks | GPL-2.0: ideas only |
| [OWASP ASVS](https://github.com/OWASP/ASVS) and [Cheat Sheets](https://github.com/OWASP/CheatSheetSeries) | Security checklist | CC BY-SA |

### 26.4 Tools outside the app

| Tool | Use |
|---|---|
| MariaDB client (`mariadb-dump`) | Full database dump and restore |
| Windows Task Scheduler | Runs the backup pull on the shop PC |
| [age](https://github.com/FiloSottile/age) | Encrypt backup files |
| [rclone](https://github.com/rclone/rclone) or [restic](https://github.com/restic/restic) | Copy to the separate cloud account and drives |
| [gitleaks](https://github.com/gitleaks/gitleaks) | Find passwords or tokens in the code |
| Docker Desktop | Test copy of the database |
| [QZ Tray](https://github.com/qzind/tray) (optional) | Print to thermal and label printers without the print window; check its licence and signing cost first |
| Lighthouse, an uptime monitor, error tracking (optional) | Speed, downtime and crash alerts |

**Hardware:** shop PC, USB barcode scanner, 80 mm receipt printer, label printer (model still to be told), A4 printer, two external drives, UPS for PC and router, one Android phone and one iPhone for testing.

### 26.5 Components to build ourselves

| Kind | Parts |
|---|---|
| Layout | PageShell, Tabs, DataList, Sheet/Dialog, FormLayout, StickyActionBar |
| Inputs | Money, weight, purity, percent, phone, date, customer picker, scan box, photo capture, PIN |
| Show | StatusChip, MoneyStrip, StatCard, ChartCard, Timeline, LTV/ratio meter, ledger table |
| Flow | ConfirmSheet with amount, DraftBanner, toast, empty/error/offline states |
| Domain (pure, tested) | Interest engine, pricing and GST, old metal valuation, LTV, stock totals, rounding |
| Server | Posting service, reversal service, duplicate key, permission check, snapshot, report engine, backup exporter and restore checker |

Several already exist (PinDialog, DraftBanner, MultiSelectList, PurityCombobox and others): check and reuse before building.

### 26.6 Research: what is known and who must confirm

Information only: **the app enforces none of these** (section 27). One web search per topic on 29 December 2026. These are not legal or tax advice, and most sources are private websites.

| Topic | What the search showed | Confirm with |
|---|---|---|
| Cash and PAN | Sources agree on a ₹2 lakh cash limit (same person, day, transaction or occasion) and PAN above ₹2 lakh, Form 97 replacing Form 60. Section and rule numbers under the new Act differ between sources ([IIFL](https://www.iifl.com/blogs/gold-loan/gold-cash-purchase-limit-india), [Jwero](https://jwero.ai/blog/cash-limit-pan-jewellery-sale)) | CA |
| Girvi interest (UP) | The [UP Money-lending Act 1976](https://www.indiacode.nic.in/bitstream/123456789/11718/1/money_lending_(english).pdf) bars interest above government-notified rates. A [commercial guide](https://pawnsoftware.in/pages/gold-loan-interest-rules-india.html) points to a separate UP Pawn Brokers Act 1969 for pledge loans. Current cap, compounding rule and which Act applies to you: **not established** | Lawyer |
| Hallmarking | BIS revised jeweller guidelines in July 2026 ([BIS](https://www.bis.gov.in/wp-content/uploads/2026/07/Guidelines-for-Jewellers.pdf), not read in full); HUID now covers silver hallmarking too ([AIR News](https://newsonair.gov.in/bis-expands-hallmark-unique-identification-based-silver-hallmarking-ecosystem/)) | Read the BIS document |
| Hosting | Hostinger advertises daily and on-demand backups. Remote database access, scheduled jobs and how long backups are kept: **not found** | hPanel or support |
| GST on old gold exchange, goods on approval, memo billing | Not researched successfully | CA |
| Re-pledge above customer loan (s.179) | Not researched | Lawyer |

**Still to research before the matching phase:** label printer commands (after you give the model); offline billing design; data protection duties for ID photos; multi-branch data separation.

**From your shop:** printed samples of your current bill and girvi slip, one month of paper register (for the 30-day match), current interest and LTV rules, category and purity list, and staff names with roles.

## 27. Owner's rules: no money limits, no enforced legal rules, GST under your control

### Money
No cap, block or compulsory PAN on any amount received or paid, in cash or any mode: sales, udhari, advances, old metal, girvi, vendor girvi, cash and bank. Interest rates have no upper limit.

**Once, so you know:** private sources say taking ₹2 lakh or more in cash from one person can bring a tax penalty equal to the amount, on the jeweller. The app will not stop or warn you.

| Today in the code | Change |
|---|---|
| Vendor amount blocked above customer dues (s.179) | Remove the block |
| Owner PIN for a top-up above 65% LTV | Remove the LTV condition; LTV is shown as a suggestion |
| Part release blocked if remaining items fall below 50% LTV | Show a warning, allow it |
| Unused girvi cash-limit flag | Delete |
| Sale compliance check | Already allows every amount; remove it or keep only as a record |

The cash and PAN blocks and tests in your two documents and in the project addendum are dropped.

**What stays, because it keeps your books correct and limits no amount:** no selling stock you do not have; one press saves one record; the server calculates interest, you may take any amount and the difference is recorded as discount or extra (advance); last ornaments are not released while principal is still due; cancel by reversal; login and roles for staff.

### GST
Found in the code: the Settings screen saves a GST switch and rates, but the bill screen and the save do not read them; 3% is fixed in the calculation, in purchase lots and in the GST report (which shows 3% of revenue even for bills without GST).

| Setting | Behaviour |
|---|---|
| GST on/off (whole shop) | Off: no GST line, no GSTIN on the bill, separate bill number series, GST reports hidden |
| Per bill | Switch on the bill screen, starting from the shop setting |
| Rates | Editable: jewellery, making, job work, and per category if wanted |
| Type | CGST + SGST or IGST; margin scheme stays as an option |
| Price | Tax added on top, or included in the price |
| History | Each bill keeps the GST it was saved with; changes affect new bills only |

One GST calculation is used by billing, orders, memo conversion, purchase lots, reports and documents. Turning GST off in the app changes only what the app calculates, not what is due to the department.

**Tests:** GST off bill shows zero tax everywhere; changing a rate leaves old bills unchanged; report totals equal the sum of bill tax; any cash amount saves without a block.

## 28. Customer list

**Today:** search by name, Hindi name, phone, relation name and ID number; tag filter; newest first. No search by village, bill or packet; no dues or girvi columns; no other sorting.

**Upgrade**
- Columns (choose and reorder): photo, name, father/husband, village, mobile, girvi principal, interest today, udhari, advance, old metal credit, open orders, last visit.
- One search box: name, mobile (last 4), village, packet, bill, order, tag number; works in Hindi and English.
- Saved filters: overdue, high dues, girvi active, orders due, top buyers, not visited, incomplete profile.
- Sort by any column; totals at the bottom for the filtered list.
- Row actions: call, WhatsApp, new bill, take payment, new girvi, new order.
- Select many: statement, message one by one, tag, export.
- Phone: cards with photo, name, total due and two buttons.
- Duplicate warning while adding; merge with a preview of everything that will move.

## 29. Customer 360

**Today:** a pop-up with Overview, Sales, Girvi, Vendor girvi, Old gold, Khata and Timeline. No orders, jangad, payments or documents.

**Upgrade to a full page with its own address** (the pop-up stays as a quick look).

| Area | Content |
|---|---|
| Header | Photo, names, mobile, village, ID, tags, family/guarantor links |
| Position strip | Girvi principal, interest today, udhari, advance, metal balance, old metal credit, **net: customer owes / shop owes** |
| Needs attention | Overdue, promise date, order ready, jangad deadline, packet with vendor |
| Tabs | Overview, Sales, Girvi, Udhari, Orders, Jangad, Old metal, Payments, Documents, Notes |
| Timeline | Every event by date; filter by type; each opens its record |
| Actions | New bill, Take payment, New girvi, New order, Release calculator, Statement, Message |

Each tab shows its total, the running list and the next action. All figures come from the ledgers, so the strip, the tabs and the reports cannot differ. Statement PDF for any date range, all modules or one.

## 30. Jewellery on demand (orders)

**Today:** Booked, Metal issued, Ready, Delivered, plus cancel. The advance reaches the payment list. Karigar metal is kept in a separate list that stock and the metal ledger do not see. There are two different karigar reconcile routes.

**Full series of events**

| # | Event | Stock and metal | Money | Customer / karigar ledger | Accounts |
|---|---|---|---|---|---|
| 1 | Enquiry / estimate | None | None | Note | None |
| 2 | Book: design, size, photos, target weight, rate fixed or open | None | None | Order opened | None |
| 3 | Advance (money) | None | In | Advance balance | Cash or bank / Customer advance |
| 4 | Customer gives old gold | Customer metal held (not your stock) | None | Customer metal balance | Memo entry |
| 5 | Design approval | None | None | Note with photo | None |
| 6 | Issue metal to karigar | Out of your stock or customer metal, into karigar balance | None | Karigar metal account | With karigar / Stock |
| 7 | Receive work: weigh, check purity, scrap, wastage | Finished piece in as **Reserved**; scrap back | None | Karigar balance cleared or disputed | Stock / With karigar; loss |
| 8 | Labour payment | None | Out | Karigar account | Making expense / Cash or bank |
| 9 | Revise (date, weight, design) | None | Extra advance if any | Change history | As 3 |
| 10 | Ready: message customer | None | None | Reminder | None |
| 11 | Deliver: final bill | Piece out | Balance in, or udhari | Advance and metal adjusted | Sale, GST if on, cost |
| 12 | Cancel | Piece back to open stock or stays with karigar | Refund or forfeit, any amount | Order closed | Reversal |

Statuses: Enquiry, Booked, With karigar, Quality check, Ready, Delivered, Cancelled, plus On hold.

**Order screen:** board by status and a list; due today / late / ready counters; card with photo, customer, karigar, promise date, advance, balance; inside: Details, Payments, Karigar, Changes, Documents. Printed: order slip, karigar job card, delivery bill.

## 31. Accounts, day opening and closing, jangad, opening balances, pure metal, backups

### Accounts
**Today:** trial balance and balance sheet, day book, manual voucher, P&L and GST tabs. Many money events never reach them (U8, U14, U16 and section 2), so the figures cannot yet be trusted.

**Upgrade:** every event posts automatically; tabs Day book, Cash, Bank, Party ledgers, Journal, Trial balance, P&L, Balance sheet, GST. Click a figure to open its entries and then the bill. Plain-word view ("money in / out, you owe / owed to you") beside the debit-credit view. Bank matching against the statement. Month lock and year close.

### Day opening and closing
**Today:** there is a closing checklist but no opening.

| Step | What happens |
|---|---|
| **Open day** | Carry yesterday's closing cash, bank and metal; count notes by denomination; record difference with reason; set today's gold and silver rates; show what is due today (promises, orders, jangad, vendor, girvi) |
| **During day** | Every entry carries today's business date (India time) |
| **Close day** | App works out book cash and bank itself; count notes; weigh chosen trays; tick packets; see the difference; reason and PIN; post difference; backup; **lock the day** |
| **Reopen** | Owner only, with reason; logged |

One "today" function for the whole app, in India time.

### Jangad (goods on approval)
Issue: piece shows **On approval**, still your stock; deposit goes to cashbook and customer ledger; challan printed. Return: weigh; difference needs approval; refund or keep deposit. Keep: opens the bill with the piece filled in; it becomes sold only when the bill saves. Late: alert, follow-up. Lost/not returned: amount owed is raised on the customer, deposit set off. Screen: With customer, Due today, Late, Closed.

### Opening balances (day 1)
**Today:** a PIN-protected entry that checks the opening trial balance.
**Upgrade:** a guided list: cash and bank, stock by category (weigh and count), memo stock, old metal, each customer's udhari, advance and girvi with original dates and interest paid till date, vendor girvi, wholesaler and karigar balances. Preview, check totals against paper, then lock. Corrections later by adjustment entry. Import from Excel with error preview.

### Pure metal
**Today:** worked out from the current status of items, jangad, girvi, scrap, karigar issues, memo and open-rate lots. Memo pieces may be counted twice (not verified). The metal close passes differences up to 50 mg, fixed in code.
**Upgrade:** built from the metal ledger. Fine gold and silver shown by place: showcase/vault, on approval, karigar, refinery, old metal; separately: memo (not yours), customer metal, girvi packets (custody), with vendor. Net position = owned minus what you owe in metal. Trend chart; tolerance set in Settings.

### Backups
As section 14, plus one **Backup** screen: last good backup by layer, size, row and money totals, *Back up now*, *Test restore*, red warning when old. The present end-of-day archive holds 5 lists only and is replaced.

## 32. How modules stay in step

**Rule:** a module never edits another module's figures. It saves one event; the posting service writes all ledgers in one transaction; every screen reads the ledgers.

| Event | Stock/metal | Cash/bank | Customer | Vendor/karigar | Accounts | Also updates |
|---|---|---|---|---|---|---|
| Sale | Out | In | Bill, due | - | Sale, GST, cost | Order, jangad, memo |
| Return / cancel | Back | Out | Credit | - | Reversal | Same links |
| Old metal buy | Old metal in | Out or adjusted | History | - | Old metal stock | Bill, order |
| Udhari receipt | - | In | Due down | - | Receivable | Follow-ups |
| Girvi given / paid / released | Packet in / out | Out / in | Loan | Recall if with vendor | Loan, interest | Custody, delivery queue |
| Vendor girvi / return | Packet moves | In / out | Packet place shown | Vendor loan | Vendor loan, cost | Waiting queue |
| Memo receive / sell / return | Memo in / out | - / In | Bill | Wholesaler payable | Only on sale or keep | Due alerts |
| Order events | Section 30 | Advance, labour | Order, advance | Karigar metal | Section 30 | Stock Reserved |
| Jangad events | On approval / back | Deposit | Deposit, due | - | Deposit liability | Stock status |
| Day close | Metal check | Counted | - | - | Difference | Day lock, backup |

**Keeping screens fresh:** after a save the screen reloads every affected figure (dashboard, list, 360, reports) without a page reload; other open devices refresh on return to the screen and every short while.

**Nightly self-check (shows red on the dashboard):** stock equals movements; cash equals cashbook and accounts; customer balances equal their entries; debit equals credit; every sold piece has a bill; every packet has one place; metal ledger equals pure-metal screen.

## 33. Where these fit in the order of work

| Phase (section 17) | Adds |
|---|---|
| 1 Urgent fixes | U13-U16 |
| 3 Posting engine | Orders, jangad and day events; one India-time business date; day lock |
| 4 Inventory and sales | Jangad flow, pure metal from ledger |
| 6 Girvi | Waiting queue and vendor sync |
| 7 Screens | Customer list, Customer 360 page, order board |
| 8 Reports | Accounts tabs, nightly self-check |
| 9 Backup | Backup screen |
| New 3b | Opening balances wizard, before the paper-book comparison |

