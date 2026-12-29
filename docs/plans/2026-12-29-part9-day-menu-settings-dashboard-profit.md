# Part 9 plan: phone menu, day open/close, settings, dashboard, profit, large figures

Date: 29 Dec 2026. **Plan only, no app code changed.** "Tried" means reproduced on a throwaway copy with made-up records. "Read" means seen in the code. Live data was only read.

Mockup: `mockups/2026-12-29-part9.html`.

---

## 0. Fix these first

| # | Problem | How found |
|---|---|---|
| U1 | A **staff login can read your profit**: profit and loss, per-bill profit, trial balance | Tried |
| U2 | A manager presses Save in Settings, sees **"Settings saved"**, and nothing is saved | Tried |
| U3 | Your live settings hold **sample details**: address "Main Bazaar, Jewellery Market", GSTIN 07AAAAA0000A1Z5, no phone. The bill screen prints the address and GSTIN | Live data, read |
| U4 | With no gold rate set, the app shows a **made-up ₹7,500/g** (header; also old gold, girvi and metal screens) | Tried, read |
| U5 | On a phone there is **no menu entry for any sub-page**, including Udhari and Sales History | Tried |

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

## 7. Build order

| Stage | Contents | Done when |
|---|---|---|
| 9A | U1 to U5 | Staff refused; save verified; no made-up rate; every page reachable on a phone |
| 9B | Money display and box, settings centre | Each setting changes the screen that uses it |
| 9C | Day open and close | Cases D1 to D20 as tests and on screen |
| 9D | Profit engine, cost capture, bills without cost | The three screens agree |
| 9E | Dashboard | 320 px to desktop |
| 9F | Tables to cards, paging, numbering | No sideways swiping on phone |

Each stage is shown to you and goes live only when you say so. The requirement, design and technical documents are updated with each.

## 8. Choices for you (recommended in brackets)
1. A sale after the day is closed: (goes to the next day) or ask the owner to reopen.
2. Bills with no cost: (you enter it, estimates marked) or leave unknown.
3. Profit and cost visible to: (owner only) or owner and manager.
4. Dashboard: (three tabs) or one page.
5. Opening the day before billing: (reminder only) or required.
