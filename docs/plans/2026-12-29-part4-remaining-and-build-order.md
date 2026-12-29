# Part 4: Everything else, and the order to build it all

Date: 29 Dec 2026. **Plan only, no app code changed.**

---

## 1. Items left unbuilt from the first plan

| Item | Plan | Done when | Where |
|---|---|---|---|
| Cost of goods in profit and loss | Posted at sale from item cost | Profit matches items sold | Part 1, stage B |
| Old second sale route | Removed | Only one way to bill | Part 1 |
| Month-by-month simple against compound chart | Built into customer girvi | Chart matches table | Part 2 |
| Document template editor | Template settings | Preview matches print | Part 3 |
| **Day opening with rates and dues** | One screen: enter rates, count cash, then today's list (udhari promises, girvi due, wholesaler due, orders, jangad deadlines, unsolved exceptions) | Each line opens its record | Stage R1 |
| **Five-step new girvi form** | Customer → items and photos → value → terms → review and print; saves a draft at each step | Works on a phone | Stage R2 |
| **Excel import of starting figures** | Download a sample sheet, upload, preview every row with errors, save all or nothing, reversible. Covers stock, udhari, girvi with original dates, vendor girvi, wholesaler, memo, karigar | Totals match your sheet | Stage R3 |
| **Automatic off-site backup** | Nightly encrypted file copied to a place outside the server, last 30 kept, a warning if one is missed, a restore test each month | A restore from the copy succeeds | Stage R4 |
| **Making charge GST rate** | Separate setting, used only on GST bills | Bill matches the setting | Stage R5 |
| **Large screens split** | Billing, girvi, udhari, jangad and vendor girvi (1,200 to 1,850 lines each) are split when each is next changed | No change in behaviour | With each stage |
| **Branches / franchise** | Branch list, each record tagged with a branch, staff limited to their branch, stock transfer, combined reports | One branch cannot see another's records | After a 30-day paper-book check, and only when you want a second shop |

## 2. Housekeeping

| Item | Who |
|---|---|
| Revoke the GitHub token stored in the project's remote address | You |
| Set and write down the backup key on the server | You |
| The database copies on this computer (`njms-backups`) hold customer details **without encryption**: delete or encrypt them | You decide |
| Update the project documents before each stage | Me |
| Click through every screen, not only billing, after each stage | Me |

---

## 3. Recommended build order

| # | Stage | Why here |
|---|---|---|
| 0 | **Urgent fixes:** profit and loss year, India date, making percent, Khata breakdown button, invented profit (7-fix), dashboard figures (6A) | Small; wrong figures today, and the first matters on 1 January |
| 1 | Billing from stock with correct rates (1A) | Bills can be wrong today |
| 2 | One interest engine, with before-and-after report (3D) | Interest can be lost today |
| 3 | Wholesaler accounts, bhav katna and cost of goods (1B to 1D) | Your main new need; real profit needs it |
| 4 | Stock module (5A to 5D) | Uses the source and cost from stage 3 |
| 5 | Metal position and menus (1E, 1F) | Needs stage 3 figures |
| 6 | Document engine, non-GST bill, hidden firm names (3A, 3B) | Needed by sales and customer pages |
| 7 | Sales History (7A to 7D) | Uses stages 3 and 6 |
| 8 | Customer 360 and customer list (2A to 2D) | Uses stages 2 and 6 |
| 9 | Dashboard to-do, position and trends (6B to 6D) | Draws on everything above |
| 10 | Remaining documents, share, export (3C) | |
| 11 | Day opening, girvi form, import, backups, GST setting (R1 to R5) | |
| 12 | Branches | Only when wanted |

Plans for stock, dashboard and sales are Parts 5, 6 and 7. A mockup of the three screens is in `mockups/2026-12-29-screens.html`.

**Every stage:** document change → build → automatic tests → check on phone and computer widths → back up the database → put live only after your yes.

---

## 4. All open choices in one place

"Use your recommendations" accepts the defaults below.

| Part | Choice | Recommended |
|---|---|---|
| 1 | Item cost after a rate cut | stays; difference is gain or loss |
| 1 | How the wholesaler counts grams | weight × touch (**confirm**) |
| 1 | Making charges to him | in rupees (**confirm**) |
| 1 | Which bill a cut applies to | oldest first |
| 1 | Repair charge with no stock item | allowed |
| 1 | Cover buttons after a bill | shown to owner and manager |
| 1 | Unpaid stock you already have | totals per wholesaler |
| 1 | Old second sale route | removed |
| 2 | Staff see customer dues | yes; no cost or profit |
| 3 | Counting rule for new loans | calendar months |
| 3 | Old udhari | unchanged until you approve the report |
| 3 | Shop name on girvi papers | hidden |
| 3 | Sharing library | add it |
| 4 | Where backup copies go | your Google Drive (needs your sign-in) |
