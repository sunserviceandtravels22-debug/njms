# Part 9 plan: phone menu, day open/close, settings, dashboard, profit, large figures, stock, tray weighing, cash and bank, audit log

Date: 29 Dec 2026. **Built 30 Dec 2026; see docs/00_PROGRESS.md for what differs and what is left.** As first written: plan only. "Tried" means reproduced on a throwaway copy with made-up records. "Read" means seen in the code. Live data was only read.

Mockup: `mockups/2026-12-29-part9.html`.

---

## 0. Fix these first

| # | Problem | How found |
|---|---|---|
| U1 | A **staff login can read your profit and the whole audit log** | Tried |
| U2 | A manager presses Save in Settings, sees **"Settings saved"**, and nothing is saved | Tried |
| U3 | Your live settings hold **sample details**: address "Main Bazaar, Jewellery Market", GSTIN 07AAAAA0000A1Z5, no phone. The bill screen prints the address and GSTIN | Live data, read |
| U4 | With no gold rate set, the app shows a **made-up ₹7,500/g** (header; also old gold, girvi and metal screens) | Tried, read |
| U5 | On a phone there is **no menu entry for any sub-page**, including Udhari and Sales History | Tried |
| U6 | "Add many" opens with **7 made-up items**; one tap adds them to your stock | Tried |
| U7 | Cash book **totals are wrong beyond 50 entries** (showed ₹50,018 where the truth was ₹1,35,018) | Tried |
| U8 | A cash entry has **no "what for"**, so owner's money put in counts as income | Tried |
| U9 | Settling a bank receipt **counts it twice** (₹70,000 became ₹1,40,000); a bounced cheque stays in the bank book | Tried |

U6 to U9 have **not touched your live records**: no made-up stock, hand-entered cash lines, settlements or cheques exist there.

About U3: clearing a box does not stick. The screen shows the sample again and the next Save writes it back.

---

## 1. Phone menu and page width

### Found
- "More" lists the 12 main items only. About 20 sub-pages have no way in from the menu.
- Day Close is in no menu at all, on phone or computer. It is one button on the dashboard.
- Header buttons are 26 to 41 px tall; the target is 44 px.
- About 30 screens measured at 360 px and 320 px: **none is wider than the screen**. But these force sideways swiping inside tables: customer page, reports, audit log, accounts, sales, stock, memo stock, vendor girvi, girvi, wholesalers.
- I could not reproduce a whole page not fitting. If you still see it after stage 9A, a screenshot and your phone model will settle it (large system text and pop-ups were not measured).

### Plan
1. **One menu list** feeds the computer sidebar, the phone menu and the page tabs, so they cannot differ.
2. **Phone "Menu"**: full screen, each group opens to show its pages, a search box, your pinned pages on top. The phone's back button closes it.
3. **Tabs under the header** for pages in the same group, e.g. New bill · History · Udhari · Old gold.
4. **Day** gets its own menu entry and a header chip: "Day open" or "Day closed".
5. Header keeps: back, rate, +, alerts, search. Language moves into the menu.
6. **Tables become cards** below 1024 px on the ten screens above.

---

## 2. Day open and day close

### Found
- One screen does both, with a long to-do list above it.
- The note boxes start at **0**, so an uncounted drawer looks like all the cash is missing. With a reason and PIN it would be booked as a shortage.
- Only today can be closed. A forgotten day can never be closed.
- After closing, **every bill and receipt is refused** for the rest of the day until the owner reopens.
- Opening the day changes nothing else.
- UPI, card and bank money are not checked. "Stock verified" is only a tick box.
- Large figures run into each other.
- Never used on your live data.

### New flow
`Not opened → Open → Counting → Closed` (and `Reopened`, owner only).

**Open (one screen):** yesterday's closing count is shown. Press "Matches", or count again and give a reason.

**Close (four steps):**
1. Count cash (empty boxes, not zeros; "drawer is empty" is its own tick).
2. Check other money: UPI, card, bank totals against your phone or statement; cheques waiting.
3. Stock and packets: piece count by tray, optional weighing, girvi packets in and out.
4. Review: what came in, what went out, difference, what is still pending. Close, then print or send the day summary.

### Every case

| # | Case | What happens |
|---|---|---|
| D1 | Normal day | Open, work, close |
| D2 | Opening count differs from last close | Reason; difference recorded |
| D3 | Forgot to open | Billing still works; day is marked "opened without count" |
| D4 | Forgot to close yesterday | Next morning: "Close yesterday first", or skip with a reason |
| D5 | Holiday, several days | Closed together as "no trade" |
| D6 | Sale after closing | Goes into the next business day (or reopen) |
| D7 | Cash short | Reason and PIN; booked as shortage; flagged |
| D8 | Cash extra | Reason; booked as excess |
| D9 | Drawer not counted | Cannot close |
| D10 | Difference above your limit | Owner PIN only |
| D11 | Owner takes cash home | "Take out cash" before closing: drawing, not shortage |
| D12 | Cash to bank | "Deposit" moves it from drawer to bank |
| D13 | Owner adds cash | "Add cash": capital, not sales |
| D14 | Mistake found after closing | Owner reopens; the next close lists what changed |
| D15 | Entry dated into a closed day | Refused, with the reason in plain words |
| D16 | Two people closing at once | The second sees it is closed |
| D17 | Internet drops while counting | Count is kept on the phone |
| D18 | Books show negative cash | Close is blocked and the entries are listed |
| D19 | First day of use | Opening cash is entered once |
| D20 | Shop open past midnight | "Day ends at" setting |

### Wiring
- A new `BusinessDay` record: date, state, who, counts by note, expected, counted, difference, reopen history.
- One day service used by the screen, the header chip, the dashboard and billing.
- Difference, drawing, deposit and capital each post to their own account.

---

## 3. Settings: one control centre

### Found
- Save writes eight items one at a time and never checks the answer (U2).
- Two separate forms, each with its own Save.
- **Boxes that change nothing:** girvi loan limit %, silver interest, udhari due days, making GST %.
- **Rules with no box:** require HUID, GST type, girvi notice days, bill numbering.
- Two different defaults for gold interest (2% and 1.5%).
- No limits are checked, and the save route accepts any key, including the day lock.

### Design
- **One list of settings in code**: name, type, unit, default, smallest and largest, who may change it, which screens use it. The screen, the checks and the server are all built from it.
- A test fails if a setting is not used anywhere.
- Phone: a list of sections; tap to open; one Save per section; "Saved" only when the server confirms; warning before leaving unsaved.
- Search box, change history (who, when, old → new), reset to default, export a copy.

### Sections
| Section | Contents |
|---|---|
| Shop | name, address, phones, GSTIN or "not registered", state, BIS number, logo, signature, UPI QR, bank details |
| Bills and receipts | numbering and yearly restart, terms, footer, paper size, what to show, language |
| Tax | GST on/off, jewellery and making rates, price includes GST, margin scheme, HSN, rounding |
| Rates | today's gold and silver, history, reminder, **block billing if not set** |
| Selling | making, wastage, hallmark fee, discount limit by role, require HUID, require cost, lot categories |
| Girvi | interest, compounding, loan limit, notice days, minimum days, ticket text |
| Udhari | due days, interest, grace, staff waiver, credit limit, reminders |
| Wholesalers and vendors | vendor rate and share, touch defaults |
| Day and cash | day ends at, difference limit, after-close rule, require opening |
| Profit and accounts | financial year, estimated cost rule, month lock |
| People and security | users, roles, PINs, who sees profit and cost, auto sign-out, sign-in history |
| Backup and data | back up now, reminder, export to Excel, opening balances |
| Messages and labels | WhatsApp text, barcode labels, printer |
| Screen | language, text size, hide money, lakh/crore display |
| Health | books balance, stock mismatches, last backup, app version |

---

## 4. Dashboard

### Today it shows
Backup warning, 10 figure tiles, to-do, "where you stand", two large rate cards, four summary cards, six shortcut buttons, vendor girvi panel, delivery queue, sales chart, stock pie, customer count. Several repeat each other.

### Remove or shrink
| Block | Action |
|---|---|
| Shortcut buttons | Remove (the bottom bar and + already do this) |
| Two large rate cards | One thin rate line |
| Four summary cards | Remove (repeated elsewhere) |
| Vendor girvi panel | One line under "You owe" |
| Stock pie, customer count | Move to Stock and Customers |
| Ten tiles | Four, with "more" |

### New layout: three tabs
| Tab | Contents |
|---|---|
| **Today** | day status with Open/Close button, rate line, money in, sales, profit (owner), to collect, to-do, deliveries due |
| **Money** | cash, bank and UPI now; owed to you; you owe; due this week |
| **Business** (owner) | this month vs last, profit trend, best categories, slow stock, bills without cost |

---

## 5. Profit

### Found
- **None of your 9 bill lines has a cost**, so no bill's profit is known.
- The profit and loss statement treats a sale with no cost as **100% profit**.
- Goods given on udhari without a bill are counted as sales with no cost.
- So two screens disagree: on the same test data, Sales showed ₹90.25 crore and the statement ₹145.8 crore.
- Order delivery and memo-piece sales record no cost on the bill line.
- The item history uses a third formula.

### One definition, one calculation
```
Sales value   = bill value after discounts, before GST, less returns
Cost          = fixed on each bill line at the moment of sale
Gross profit  = Sales value − Cost
Net profit    = Gross profit
              + girvi interest + udhari interest + metal rate gain + other income
              − shop expenses − vendor interest − write-offs − discounts
              − cash shortage − metal rate loss − refining loss
```
**Never counted:** GST, money lent or returned, udhari collections, owner's capital or drawings, stock purchases, wholesaler payments.

Every profit figure says how complete it is: "Profit ₹X on ₹Y of sales. ₹Z of sales have no cost and are left out."

### Cases
| Case | Treatment |
|---|---|
| Discount on a line or the whole bill | Lowers sales value, shared across lines |
| Price includes GST | GST taken out first |
| Repair or polish only | Full value, cost zero and known |
| Old gold in exchange | Sale counted in full; old gold becomes stock at the agreed value |
| Old gold later melted or sold | Difference is a gain or loss |
| Return, exchange, cancel | Sales and cost both reversed |
| Part of a lot sold | Cost by weight |
| Wholesaler goods, rate not yet fixed | Cost at the day's rate; the later difference is rate gain or loss |
| Order with advance | Counted at delivery |
| Sold on udhari | Profit at sale; a "cash received" view is separate |
| Udhari written off | An expense |
| Free gift | Cost, no sales value |
| Selling below cost | Warning before saving |
| Goods given without a bill | Ask to make a bill; until then listed as "not billed" |

### Getting costs in
- Ask for cost (or rate and touch) whenever stock is added, including from the billing screen.
- A screen **"Bills without cost"**: enter the cost once, with the date and who entered it.
- Optional estimate from weight, purity and that day's rate, **always marked "estimate"**.

### Proof
Fixed examples as tests, and one check that Sales page, reports and the statement give the same gross profit.

---

## 6. Large figures

### Already safe
Money is stored as whole paise in a type that holds far more than any turnover you will reach.

### Found
- Figures overlap on Day Close; accounts and report tables cut them off.
- Amounts are typed with no commas, so one extra zero is easy to miss.
- Weights show as "100000.000 g".
- Sales history and several reports read every record to show one page.
- Udhari and old-gold numbers use four random digits, which will collide as volume grows.
- Three different bill numbering styles; the order one can repeat a number.

### Plan
- One **money display**: full figure or lakh/crore, tap for exact, never broken mid-number.
- One **money box**: commas as you type, the amount in words below, a confirm above your limit.
- Weights switch to kg.
- Pages load in parts, with totals worked out on the server.
- Running numbers from a counter, one bill numbering rule.
- Test data of ₹999 crore at 320 px is part of every screen check.

---

## 7. Stock: adding many at once, and every other case

### Found
- "Add many" starts with 7 made-up rows and a "Load Demo Stock" button (U6).
- On a phone it is a table 957 px wider than the screen.
- No cost, quantity, supplier or photo. Lot categories are ignored. No draft, so leaving the page loses the typing.
- Duplicate HUID and odd weights (stone heavier than gross) are not refused.
- Tag numbers are made by counting rows, so they collide.
- **Stock added with a cost never enters the stock account.** After one sale the account showed −₹50,000.

### New "Add many"
1. **Where it came from**: bought and paid, from a wholesaler, on memo, remade from old metal, back from a karigar, opening stock. This decides the accounts entry.
2. **Set once for all**: category, purity, making, supplier, rate or touch.
3. **Enter pieces**
   - Phone: one card at a time, weight first, "Save and next"; camera for photo; scan HUID.
   - Computer: grid where Enter moves down; paste from Excel with a column check.
   - Shortcuts: "same item × 10", or "25 pieces, 340 g together" as a lot.
4. **Review**: totals, each error beside its row, cost, then add all or none, print tags, undo the batch.

### Every case
| # | Case | What happens |
|---|---|---|
| S1 | One unique piece | Own tag and history |
| S2 | Many alike, different weights | One card each, shared details |
| S3 | Lot sold by weight (payal, bichiya) | Pieces and grams both tracked |
| S4 | Pair or set | One tag, parts listed |
| S5 | Stone jewellery | Gross, stone, net and stone value |
| S6 | Hallmarked | HUID unique; required if you set it |
| S7 | Bars and coins | Fineness and weight |
| S8 | From a wholesaler, rate fixed or open | Posts to their account in rupees or grams |
| S9 | On memo (not yours) | Marked; never counted as yours |
| S10 | Old gold remade | Old metal goes down, stock goes up, labour added |
| S11 | Opening stock | Dated; no cash moves |
| S12 | Out on jangad, at hallmark, at karigar | A state, not a deletion; return date |
| S13 | Customer return | Back in stock with its cost |
| S14 | Returned to supplier | Reduces their account |
| S15 | Damaged, to be melted | Moves to old metal; loss recorded |
| S16 | Lost or stolen | Written off with reason; owner only |
| S17 | Weight or purity was wrong | Correction with reason; difference recorded |
| S18 | Tag lost or damaged | Reprint; same item |
| S19 | Split or join lots | Totals must match |
| S20 | Moved between counter, tray or safe | Location recorded |
| S21 | Stock take | Scan all; list of missing and unexpected |
| S22 | Added by mistake | Reverse if never sold; history stays |
| S23 | Same tag or HUID entered twice | Refused, with a link to the first |
| S24 | Internet drops while entering | Draft kept on the phone |

---

## 8. Metal position and tray weighing

### Found
- **Tray weighing cannot be used at all**: it has no boxes to type in. The app creates the day's two lines itself and then hides the form.
- It has lines only for 916 gold and 999 silver. A weight typed for any other purity would be accepted as correct, whatever it was.
- It asks for fine grams; your scale shows gross grams.
- Book figures are frozen at the first visit of the day. The screen says 0.020 g is accepted; the server uses 0.050 g.

### New tray weighing
1. **Set up trays once**: name, metal, empty weight, and which items live in each.
2. **Weigh each tray** as it is. The app knows what should be in it: expected = items' gross weight + empty tray.
3. **Difference per tray**, with the item list. Tick or scan to find the missing piece.
4. Save any time, weigh again, then a manager approves with a reason. Only approval records a loss or gain.
5. History of every count; it is step 3 of day close.

| Case | Handling |
|---|---|
| Piece missing | Shown by scanning; marked missing, followed up |
| Extra piece, or in the wrong tray | Move it with one tap |
| Sold but still in the tray | Flagged |
| Sold while counting | Count uses the list at the moment of weighing |
| Memo or customer goods in the tray | Counted, marked not yours |
| Wrong weight at intake | Correct the item with a reason |
| Grams typed as kilograms | Warning when 10 times off |
| Silver and gold | Separate allowed difference in Settings |

The **Position** tab gets the same clarity: tap any line to see the items behind it, split by purity.

---

## 9. Cash and bank

### Found
- The entry form has amount, mode, reference and note only. Everything is saved as "other income" or "expense" (U8).
- Totals are worked from one page of 50 entries (U7).
- Your note is not shown in the list and cannot be searched.
- The entry takes the date of the filter: looking at last month, a new entry lands in last month.
- The same amount twice within 10 minutes is refused, with no way to confirm.
- No card mode. "Closing balance" mixes drawer and bank.
- Register cheques are kept as drafts that expire after a year, apart from udhari cheques.

### New screen
- **Balances first**: Drawer, each bank, UPI and card money still to arrive.
- **Four buttons**: Money in, Money out, Move, Count drawer.
- Then "What is this for?" as large choices:

| Purpose | Counts in profit? |
|---|---|
| Shop expense (rent, salary, tea, power...) | Expense |
| Other income | Income |
| Owner put money in / took money out | No |
| Cash to bank / bank to cash | No |
| Paid a wholesaler or karigar | No (pays what you owe) |
| Vendor or bank interest | Expense |
| Loan taken / repaid | No |
| Correction | Cash difference |

- Party, note, bill photo, reference. The date is its own box, today by default.
- List grouped by day with a running balance per account; search note and party; totals over all entries; Excel and print.
- Sale, udhari and girvi money is shown with a link and is changed only at its source.
- **One cheque register** for every cheque: received → deposited → cleared or bounced, and a bounce reverses it at its source.

### Every case
| # | Case | Handling |
|---|---|---|
| C1 | Same amount twice | "Looks like a repeat. Save anyway?" |
| C2 | Wrong entry | Reverse with reason |
| C3 | Entry for an earlier day | Allowed if that day is open, marked "entered later" |
| C4 | More paid out than the drawer holds | Warning, then allowed with reason |
| C5 | Part cash, part UPI | One entry, two lines |
| C6 | UPI or card arrives less charges | Charge recorded as expense |
| C7 | UPI never arrives | Stays "awaiting"; reminder |
| C8 | Cheque bounces | Money taken back; what was owed is owed again |
| C9 | Two bank accounts | Each with its own balance |
| C10 | Staff takes an advance | Against their name |
| C11 | Money held for someone else | Kept apart from income |
| C12 | Monthly rent, salary | Repeat entry with one tap |
| C13 | Bank statement check | Tick off matched lines |
| C14 | Large cash | Your own warning limit; never blocked |

---

## 10. Audit log

### Found
- Any signed-in user can read all of it (U1).
- 65 of 67 entries are labelled "LEGACY", so the Sales and Stock filters show nothing.
- Search and filters look only at the newest 150 entries.
- Entries read "LOGIN_SUCCESS" with long internal codes and raw data.
- The tamper check says "verified" after checking **2 of 67** entries, and it does not cover amounts. On your live data 118 of 136 entries are unprotected.
- Some changes, such as tray weighing, are not logged.

### New log
Each entry is a sentence: **"Ramesh changed Gold Ring TAG-123 from 6.450 g to 6.300 g. Reason: weighed again."**

- Grouped by day, with the person, time and a link to the record.
- Filters: dates, person, area, and "important" (money, reversals, deletions, discounts, settings, sign-ins, after hours).
- Search and pages cover everything, not the newest 150.
- "Important today" on top; a **History** button on every bill, item, loan, udhari and customer.
- Before and after shown side by side in plain words.
- Every change is logged in the same save as the change, with amounts included in the tamper check. Older entries are marked "before protection".
- Owner and manager only; profit and cost hidden from those not allowed. Nothing can be edited or deleted. Export to Excel.

---

## 11. Build order

| Stage | Contents | Done when |
|---|---|---|
| 9A | U1 to U9 | Staff refused; saves verified; no made-up data or rate; cash totals right; every page reachable on a phone |
| 9B | Shared parts: money display and box, settings centre, plain-language audit writing | Each setting changes the screen that uses it |
| 9C | Cash and bank | Cases C1 to C14 as tests; books match the drawer |
| 9D | Stock: add many, stock account, tray weighing | Cases S1 to S24; stock account matches stock |
| 9E | Profit engine, costs, bills without cost | Sales, reports and statement agree |
| 9F | Day open and close | Cases D1 to D20 |
| 9G | Audit log screen, dashboard | 320 px to desktop |
| 9H | Tables to cards, paging, numbering | No sideways swiping on phone |

Each stage is shown to you and goes live only when you say so. The requirement, design and technical documents are updated with each.

## 12. Choices for you (recommended in brackets)
1. A sale after the day is closed: (goes to the next day) or ask the owner to reopen.
2. Bills with no cost: (you enter it, estimates marked) or leave unknown.
3. Profit and cost visible to: (owner only) or owner and manager.
4. Dashboard: (three tabs) or one page.
5. Opening the day before billing: (reminder only) or required.
6. Demo stock button: (remove it).
7. Tray weighing: (weigh each tray as it is) or type fine grams by purity.
8. Audit log visible to: (owner and manager) or owner only.
