# Part 7 plan: Sales History

Date: 29 Dec 2026. **Plan only, no app code changed.** Findings are from reading the code.

---

## 1. What is wrong today

| # | Problem | Effect |
|---|---|---|
| 1 | **The Report Centre's profit is invented:** 15% of every sale, with "purchase price" as 85%. It feeds the profit chart, the "Est. Profit" column and the CSV export | **Do not rely on that profit for any decision** |
| 2 | An old history screen (`/pos/history`, not in the menu) does the same, and shows every bill as paid in cash | Wrong if anyone opens it |
| 3 | Sales History shows only the newest 150 bills, with no date filter and no next page | Older bills are reachable only by search |
| 4 | Its totals are added from those 150 | Wrong totals |
| 5 | No filter by payment type, unpaid, GST or not, staff or metal | Hard to answer simple questions |
| 6 | Exchange offers only 50 stock items to choose from | The item may not be listed |
| 7 | Three places show sales history | Different answers |

---

## 2. New layout: one Sales page

Tabs: **Bills · Returns & exchanges · Estimates · Unpaid · Summary**

### 2.1 Top bar
Date buttons: today, yesterday, this week, this month, this financial year, custom. Search: bill number, customer, phone, tag, HUID, item name.

### 2.2 Cards (for everything matching)
Sales value · bills · average bill · received · still unpaid · gold and silver grams · old gold taken · returns · profit (owner).

### 2.3 Filters
Status, payment type, paid or unpaid, GST or non-GST, metal, category, staff, amount range.

### 2.4 The list
**Computer:** bill, date and time, customer, items, weight, total, received, due, payment type (icons), status, profit (owner), staff.
**Phone:** a card per bill: customer, total, items, paid or due, status.
Also: group by day with a subtotal, sort by any column, choose columns, select several to print or export.

### 2.5 Bill panel
Tap a bill: opens beside the list.

| Section | Shows |
|---|---|
| Summary | customer (link to 360), total, paid, due |
| Items | tag, weights, purity, rate, making, photo |
| Payments | each tender, later udhari receipts, refunds |
| History | created, printed, returned, exchanged, cancelled, by whom |
| Profit (owner) | cost and profit per item |

**Actions:** print, share, take payment, return, exchange, cancel (owner), make the same again.

### 2.6 Return and exchange, step by step
1. Pick items (scan accepted).
2. The app shows what was paid for each, after discount and tax.
3. Choose refund, credit or new item (search all stock).
4. See the difference and how it is settled.
5. Confirm with reason; stock, money and accounts update together; a note prints.

### 2.7 Summary tab
Sales by day, by category, by payment type, by staff, by metal weight; this month against last; top items; busiest hours. Each opens the matching bills.

---

## 3. Real profit

```
item profit = what the customer paid for it, before tax
            − its cost stored at sale
            − its share of bill discount
```
- Cost comes from the stock item (Part 1, cost of goods).
- **If an item has no cost, profit shows "not known",** never a guess.
- The totals say how many bills have unknown cost.
- Metal rate gain or loss from the wholesaler is shown separately.

---

## 4. Situations covered

| Situation | What happens |
|---|---|
| Cancelled bill | Shown struck through, not counted |
| Partly returned | Counted net of the return |
| Returned on a later day | Return counted on its own day |
| Exchange | Linked to the original bill |
| Bill on udhari, later paid | Due falls; history shows receipts |
| Walk-in later identified | Link to a customer |
| Back-dated bill | Marked |
| Return twice | Refused |
| Very large range | Totals on the server, rows in pages; export runs for the whole range |

## 5. Algorithms and wiring

- **One sales query** used by this page, the dashboard and reports.
- **Check:** total = received + due + old gold + advance used, per bill and in total.
- **Check:** cards equal the sum of all matching bills, not just the page.

| Route | Returns or does |
|---|---|
| `GET /sales` | filters, sort, pages, totals |
| `GET /sales/:id` | panel, payments, history |
| `GET /sales/summary` | chart data |
| `POST /sales/:id/return`, `/replace`, `/void` | existing, with the step-by-step screen |

The invented-profit routes and the old history screen are removed.

## 6. Stages

| Stage | Contents | Done when |
|---|---|---|
| 7-fix | Remove invented profit; show "not known" until cost is recorded | No 15% anywhere |
| 7A | Dates, filters, paging, true totals | Totals match the database |
| 7B | New list and bill panel | Phone and computer widths |
| 7C | Return and exchange steps | Full journey tested, stock and books tie |
| 7D | Summary tab, real profit | Profit matches cost records |

**7-fix should join the urgent fixes.**

## 7. Recommended defaults
1. Opens on this month.
2. Profit visible to the owner only.
3. Remove the old history screen.
