# Part 6 plan: Dashboard

Date: 29 Dec 2026. **Plan only, no app code changed.** Findings are from reading the code.

---

## 1. What is wrong today

| # | Problem | Effect |
|---|---|---|
| 1 | Girvi total and count leave out **overdue** loans; the "today" strip includes them | Your girvi figure is too low |
| 2 | "Credit Issued" is really all udhari still owed, without interest | Misleading name and low figure |
| 3 | The four big cards cannot be tapped | No way to see what makes them up |
| 4 | Three separate blocks load their own figures | They can disagree |
| 5 | Stock value uses made-up rates if none are saved | Looks real, is not |
| 6 | "Stock by category" counts entries, not pieces | A lot of 50 counts as 1 |
| 7 | It reports what exists, but not what to do today | Little help running the shop |

---

## 2. What the dashboard must answer, in order
1. Is today's rate set?
2. What must I do today?
3. How did today go?
4. What do I owe and who owes me?
5. Is the business moving the right way?

## 3. Layout (top to bottom on a phone)

### 3.1 Rate bar
Today's gold and silver rates, change since yesterday, and **Set rate**. If today's is missing it says so in red and shows no values that depend on it.

### 3.2 To do today
One list, most urgent first. Each line opens the exact record and has a button.

| Item | From | Button |
|---|---|---|
| Udhari promised today or overdue | Udhari | Call · Take payment |
| Girvi due or overdue | Girvi | Call · Open |
| Girvi ready to hand over | Girvi | Hand over |
| Items to recall from a financier | Vendor girvi | Recall |
| Financier interest due | Vendor girvi | Pay |
| Wholesaler money or grams due | Wholesalers | Pay · Cut rate |
| Sold today but not yet covered | Wholesalers | Cover |
| Orders due or ready | Orders | Open |
| Jangad past return date | Jangad | Settle |
| Memo goods due back | Memo | Decide |
| Low or missing stock, items without HUID | Stock | Open |
| Day not closed, backup old | System | Close · Back up |

Lines can be snoozed with a date. A done line disappears by itself.

### 3.3 Today
Sales, money in, money out, cash in drawer, gold and silver sold, old gold taken, udhari given, girvi given and repaid, profit (owner). Each with yesterday beside it.

### 3.4 Position
Two sides, each line tappable:

| Owed to you | You owe |
|---|---|
| Udhari with interest | Wholesalers: rupees and grams |
| Girvi with interest | Financiers with interest |
| | Customer advances and metal held |

Then: stock at cost and at today's rate, cash and bank, and net metal position in grams with the effect of ±₹100 per gram.

### 3.5 Trends
Sales by day (7, 30, 90 days); money in and out; sales by category; udhari and girvi outstanding by month; top customers. Each chart has a table view and opens its records.

### 3.6 Quick actions
New bill · New girvi · Take payment · Add stock · Cash entry · Scan. On a phone they stay at the bottom within thumb reach.

## 4. Who sees what

| | Staff | Manager | Owner |
|---|---|---|---|
| Rates, to-do, quick actions | yes | yes | yes |
| Today's sales and collections | own counter | yes | yes |
| Position, stock value | no | yes | yes |
| Profit, metal position | no | no | yes |

The server leaves out what a role may not see.

## 5. Arranging it
Owner can hide, show and reorder blocks. A "hide amounts" switch blurs figures when a customer is near.

## 6. Situations covered

| Situation | What happens |
|---|---|
| New shop, no data | Each block says what to do first |
| One block fails to load | The rest still show; that block offers retry |
| Offline | Last figures with their time |
| Left open overnight | Refreshes and moves to the new India day |
| Very long to-do list | Top ten, then "see all" |

## 7. Algorithms and wiring

- **One definition per figure**, shared with reports, Customer 360 and stock. "Girvi outstanding" means the same everywhere.
- **To-do** is built by rules: each rule returns records with a due date and a priority. It reuses the existing alert rules.
- Priority: overdue by days first, then amount.
- Each block has its own route so a slow one does not hold the rest: `rates`, `todo`, `today`, `position`, `trends`.
- **Test:** each figure equals the total of the list it opens.

## 8. Stages

| Stage | Contents |
|---|---|
| 6A | Correct the figures (girvi overdue, udhari name and interest, pieces) and make every card open its list |
| 6B | To-do list |
| 6C | Position and trends |
| 6D | Arrange blocks, hide amounts |

Stage 6A is small and can go with the urgent fixes. The full position block needs the wholesaler work (Part 1).
