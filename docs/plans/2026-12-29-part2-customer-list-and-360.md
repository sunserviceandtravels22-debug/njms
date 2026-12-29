# Part 2 plan: Customer list and Customer 360

Date: 29 Dec 2026. **Plan only, no app code changed.**

---

## 1. What is wrong today (from the code)

| # | Problem | Effect |
|---|---|---|
| 1 | There are two customer profiles (a page and a popup) with different contents. Khata 360 and Girvi 360 are separate again | You see different things in different places. Only the popup shows vendor girvi |
| 2 | Tapping a record mostly opens a general screen, not that record. Payments open nothing | You have to search again |
| 3 | "Net to collect" leaves out **udhari interest** | The customer appears to owe less than they do |
| 4 | No charts, no date filter; everything loads at once | Hard to read for a long-standing customer |
| 5 | "Statement" prints the whole screen | Not fit to hand over |
| 6 | "Today" is taken in UTC | Between midnight and 5:30 am, overdue flags are a day behind |
| 7 | The list is always newest-added first | Cannot sort by who owes most or who is late |

---

## 2. Customer list

**Top cards** (each one filters the list): all customers · owe you money · overdue · have girvi · you hold their advance or metal · order pending.

**Each customer:** photo, name (Hindi too), relation, village, phone, amount due, overdue days, open girvi count, last visit, tag.

**Row actions:** call, WhatsApp, new bill, take payment.

| Sort by | Filter by |
|---|---|
| Most owed | Udhari, girvi, advance, metal held |
| Longest overdue | Order pending, jangad out |
| Last visit (newest or oldest) | Village, tag |
| Biggest buyer | Not visited for 6 or 12 months |
| Name | Birthday this week |

Search stays: name (English or Hindi), phone, village, bill or girvi number. Add tag number and HUID ("who did I sell this to?").

Phone shows cards; computer shows a table. Sorting and paging happen on the server.

---

## 3. Customer 360

**One page.** The popup is removed, and every screen links here.

### 3.1 Layout

1. **Header:** photo, name, relation, village, phone, ID (masked), tag, customer since, actions.
2. **Money strip,** each figure tappable to show what makes it up:

| Figure | Made of |
|---|---|
| To collect | udhari principal + udhari interest today + girvi principal + girvi interest today |
| You hold | advance + girvi surplus payable |
| Net | to collect − what you hold |
| Metal held | their metal deposit, in grams (not mixed with money) |

3. **Needs attention:** overdue udhari, girvi near due, promise date today, order ready, jangad deadline, missing KYC.
4. **Tabs:** Overview · Bills · Udhari · Girvi · Vendor girvi · Old metal · Orders · Jangad · Money · Notes & messages · Documents.
5. **Detail panel:** tap any record and it opens beside the list (computer) or full screen (phone), with its lines, payments, history, documents and actions. Back returns to the same place.

### 3.2 What each tab shows

| Tab | List | In the detail panel |
|---|---|---|
| Bills | date, number, items, total, paid, udhari | every item with tag, weight, rate, making; returns; reprint |
| Udhari | principal, interest today, promise date, days late | interest working, part payments, take payment (this replaces the Khata 360 popup) |
| Girvi | number, principal, interest today, due | pledged items with photos, top-ups, receipts, notices, release |
| Vendor girvi | which of their items are with which financier | packet, date, amount taken, recall status |
| Old metal | weight, purity, value, how settled | item by item |
| Orders | stage, promise date, advance | timeline from booking to delivery, karigar, price |
| Jangad | pieces out, deadline | each piece: returned or billed |
| Money | every receipt and payment, reversals paired | what it was for, with a link |
| Notes & messages | calls, WhatsApp, visits, promises | add a follow-up |
| Documents | ID photos, every bill and receipt | view, print, share |

### 3.3 Journeys
- **Pledged item:** pledged → top-up → interest paid → given to financier → recalled → released.
- **Order:** booked → metal issued → making → hallmark → ready → delivered.

### 3.4 Charts
The chart library is already in the project. Each chart has a table view, and tapping a bar filters the list.

| Chart | Answers |
|---|---|
| Money in, by month | When do they pay? |
| Purchases by category | What do they buy? |
| Amount outstanding, month by month | Is it growing? |
| Girvi interest growth, simple against compound | What will it cost later? |
| Days late on each udhari | Are they reliable? |

### 3.5 Plain facts
Total bought, average bill, last visit, usual metal and purity, share of udhari paid on time, interest earned, and profit (once cost of goods is recorded in Part 1).

### 3.6 Date range and export
Filter any tab by dates. Export a statement (PDF through Part 3) or Excel.

---

## 4. Situations covered

| Situation | What happens |
|---|---|
| Two records for one person | Merge (exists already); history moves together |
| Walk-in bill that belongs to a customer | "Link to customer", recorded in the audit log |
| Family sharing one phone | Separate records, shown as "same phone" |
| Customer is a guarantor for someone | Listed under "Guarantor for" |
| Cancelled or returned bill | Shown struck through, left out of totals |
| Reversed payment | Shown with its reversal, net zero |
| No records | Plain empty state with the first action |
| Very long history | Loads in pages |
| No internet | Last loaded view with its time; actions disabled |
| Staff login | Masked ID, no cost or profit |

---

## 5. Algorithms and wiring

- **One service** works out every figure. The list, the page, reminders and reports all use it, so they cannot disagree.
- **Rule:** each total equals the sum of the rows you see when you tap it. This is an automatic test.
- Udhari and girvi interest come from the single interest engine (Part 3, section 5).
- Figures are calculated when asked. A stored summary is added only if the list becomes slow, and it can always be rebuilt.

| Route | Returns |
|---|---|
| `GET /customers` | paged list with figures, sort, filters |
| `GET /customers/:id/summary` | header, money strip, needs attention |
| `GET /customers/:id/records?type=&from=&to=&page=` | one tab |
| `GET /customers/:id/records/:type/:recordId` | detail panel |
| `GET /customers/:id/charts?from=&to=` | chart data |

Screen parts: header, money strip, attention list, tab bar, record list, detail panel, chart card. The page address keeps the tab and open record (`?tab=girvi&open=…`), so links and the back button work.

---

## 6. Build stages

| Stage | Contents | Done when |
|---|---|---|
| 2A | One figure service, including udhari interest | Totals equal their rows |
| 2B | New page, tabs, detail panel; popup removed | Every record opens itself |
| 2C | Charts, facts, journeys, date filter | Each chart matches its table |
| 2D | New customer list | Sort and filters correct at phone and computer widths |

Stage 2A fixes a wrong figure, so it comes first.

## 7. Recommended defaults (change any)
1. Staff can see what a customer owes; they cannot see cost or profit.
2. All five charts.
3. The customer list opens sorted by last visit.
