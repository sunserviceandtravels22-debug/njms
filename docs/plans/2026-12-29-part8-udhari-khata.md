# Part 8 plan: Udhari ledger and Khata 360

Date: 29 Dec 2026. **Built, not yet live:** stages 8-fix, 8A, 8B and rate changes from today (F9). Not built: the new screens (8C) and the rest of 8D. The faults marked "tried" were reproduced on a throwaway copy of the app with made-up records.

---

## 1. The broken breakdown tab

**Tried.** Opening "3. Calculation Breakdown" crashes the whole screen with `Cannot read properties of undefined (reading 'slice')` in `credit/page.tsx`, line 1675.

**Cause.** The table builds each date from a "from date". Only interest rows have one; the opening row and payment rows do not. Every account has an opening row, so **it crashes every time**.

**My earlier fix was wrong.** In stage 0 I made the "Run Calculation" button switch to this tab and reported it fixed. I never opened the tab, so that change only led to the crash.

**Fix.** Show the single date when there is no "from date". Add a test that renders every row type, and open the tab in a browser before calling it done.

---

## 2. Faults found by trying entries

Your real records (3 accounts, 5 payments) were checked, read-only: **none of them is affected.**

| # | What was tried | What happened | Should happen |
|---|---|---|---|
| F1 | Pay ₹15,000 on ₹10,000 udhari | ₹5,000 recorded as **interest income** | Extra kept as the customer's advance, or returned |
| F2 | "Interest only" ₹4,000 on an interest-free udhari | Booked as interest; principal unchanged | Refused: no interest is due |
| F3 | Pay by **Cheque** (offered in the list) | Server error | Cheque works, or is not offered |
| F4 | Pay ₹10,000 twice at the same moment | ₹20,000 taken on a ₹10,000 udhari, both accepted | Second one sees the new balance |
| F5 | Payment dated before the sale, or in 2030 | Accepted | Refused |
| F6 | Grace days 0 | Saved as 7 | Saved as 0 |
| F7 | Due date before the start date | Accepted | Refused |
| F8 | ₹9,00,000 to a customer with a ₹20,000 limit | Accepted silently | Warning, still allowed (your no-limits rule) |
| F9 | Change the rate later | Recalculated from the start: due went ₹14,640 → ₹33,200. A meaningless compounding value was also saved | Applies from the date of the change |
| F10 | "Settle" with principal only | ₹23,200 interest **waived silently**, by any staff login | Shown clearly; owner approval |
| F11 | Pay a written-off account | Accepted, and it became "Closed" | Recorded as money recovered; stays written off |
| F12 | Breakdown interest column | Adds to ₹58,204; real interest is ₹46,137 (payment rows repeat it) | Columns add up |
| F13 | Compound formula text | ₹92,067 × 2% × 515/30 shown as ₹34,071; that sum is ₹31,610 | Shows the compounding steps |
| F14 | "By customer" table | Shows ₹0 for a customer with open udhari given in cash | Same total as the accounts |
| F15 | Interest not started yet | Only one row, no reason given | "No interest until …" |

Read in the code, not tried: a wrong payment **cannot be reversed or edited**; write-off uses the UTC date; the general collection route ignores interest and gives no receipt.

---

## 3. What the module is missing

| Area | Missing |
|---|---|
| Entries | Reverse a payment; correct an udhari; add more udhari to the same account; advance held; cheque states; discount; late fee |
| Records | Receipt per payment; printable statement; signed confirmation; photo of the slip |
| Terms | History of changes; new promise date with a reason |
| Follow-up | Today's collection list; reminders; call notes; promises kept or broken |
| Safety | Legal-time-limit warning on screen; credit limit; risk mark; guarantor follow-up |

---

## 4. Every entry scenario

### A. Creating udhari

| # | Scenario | Plan |
|---|---|---|
| A1 | From a bill (part paid at counter) | Linked to the bill; items shown |
| A2 | Goods given without a bill | Asks what goods; suggests making a bill instead |
| A3 | Cash lent | Cash leaves the drawer; signature slip |
| A4 | Old udhari from the paper book | "Opening" entry with original date and interest already paid; no cash movement |
| A5 | Same customer borrows again | Choose: new account, or add to the open one |
| A6 | Guarantor | Linked to a customer record |
| A7 | No due date agreed | Default days from Settings |
| A8 | Instalments | Schedule with dates and amounts; each tracked |
| A9 | Entered twice by mistake | Warning on same customer, amount and date |

### B. Receiving money

| # | Scenario | Plan |
|---|---|---|
| B1 | Full settlement | Shows exact total; closes; receipt |
| B2 | Part payment | Split shown before saving |
| B3 | Interest only | Allowed only up to interest due |
| B4 | Principal only | Interest stays due and is shown |
| B5 | Own split agreed | Both figures typed; anything left stays due unless waived |
| B6 | More than owed | Ask: keep as advance, or give back change |
| B7 | Paid with old gold or silver | Old metal voucher linked; value reduces the dues |
| B8 | Part cash, part UPI | Several lines on one receipt |
| B9 | Cheque | Pending until cleared; bounce puts the dues back |
| B10 | One payment for several accounts | Oldest first, or choose; one receipt |
| B11 | Someone else pays | Payer's name recorded |
| B12 | Back-dated receipt | Allowed between start date and today, marked "entered later" |
| B13 | Round figure | Offers to waive the small difference |
| B14 | Advance used against a new udhari | One tap |

### C. Changing things

| # | Scenario | Plan |
|---|---|---|
| C1 | Wrong amount or date on a payment | **Reverse** with a reason, then enter again |
| C2 | Wrong udhari entry | Reverse (only if no payments, or reverse those first) |
| C3 | Change rate, compounding or grace | Applies from today; old periods keep old terms |
| C4 | Customer asks for more time | New promise date with reason; history kept |
| C5 | Waive interest | Owner; reason; shown on statement |
| C6 | Discount on principal | Owner; booked as discount |
| C7 | Write off | Owner and PIN; interest and principal shown separately |
| C8 | Money comes after write-off | "Recovered" entry |
| C9 | Bill returned or cancelled | Udhari reduced by a visible entry, not by rewriting the principal |
| C10 | Customer merged or wrongly chosen | Move account to the right customer, logged |

### D. Time and interest

| # | Scenario | Plan |
|---|---|---|
| D1 | Not yet due | "Free until …" |
| D2 | Within grace days | Says when interest starts and from which date |
| D3 | Overdue, interest after due date | Counted from due date |
| D4 | Interest from sale date | Counted from sale |
| D5 | Back to sale date if late | Explained on screen, amount shown before and after |
| D6 | Custom start date | As chosen |
| D7 | Simple or compound | Steps shown; paying never restarts compounding |
| D8 | Principal paid, interest left | Status "Interest due", stays in lists |

---

## 5. Rules that must always hold

1. Due = principal left + interest left, the same on every screen.
2. Every rupee received is principal, interest or advance. Never anything else.
3. Interest recorded can never exceed interest due.
4. Entries are never edited or deleted, only reversed.
5. The breakdown's rows add up to the totals.
6. The accounts books match the udhari totals.
7. Two people saving at once: the second sees the first.
8. A past period keeps the terms that applied then.

---

## 6. New screens

A mockup is in `mockups/2026-12-29-udhari.html`.

**Udhari list.** Cards: total due, due today, overdue, promised this week. Tabs: To collect · All accounts · By customer · Closed. Sort by most owed, longest late, next promise. Each row: name, due now, days late, next step, call and take payment.

**Account page** (a full page, not a popup). The top shows one figure, **Due today**, with principal and interest under it and one button, **Take payment**.

| Tab | Contents |
|---|---|
| Summary | dates, terms in plain words, "why this amount", items, guarantor |
| Take payment | amount, quick buttons (all, interest only, round off), live split, balance after |
| Breakdown | one row per event: date, what happened, interest added, paid, balance; totals; tap a row to see the arithmetic |
| Terms | change from today, with history; "what if" calculator kept apart and marked |
| History | every entry, reversal, reminder, call and print |

On a phone the figure and the button stay visible; tabs scroll sideways; nothing opens behind the keyboard.

## 7. Suggestions the app can make
- "Take ₹X to close today" and "₹Y if paid tomorrow"
- Round-off waiver within a small limit
- "Interest doubles in N months if unpaid"
- Call list for today, ordered by amount and days late
- Ready WhatsApp message in Hindi or English
- Warning before the 3-year limit for legal recovery runs out, with "get a signature"
- "This customer paid late 2 of the last 3 times" when lending again
- Above credit limit: warning, never a block

## 8. Who can do what

| Action | Staff | Manager | Owner |
|---|---|---|---|
| Create udhari, take payment | yes | yes | yes |
| Waive up to the round-off limit | yes | yes | yes |
| Waive more, discount, change terms | no | no | yes |
| Reverse a payment | no | yes | yes |
| Write off | no | no | yes + PIN |

## 9. Data and wiring
- One udhari service does every entry; the screens only ask it.
- Each save: check role → lock the account → work out the balance → write entry, cash row, accounts journal, log → commit.
- New: reversal link on payments; terms versions with a start date; promise history; advance; cheque state; instalments.
- One calculation returns the breakdown rows **and** the totals, so they cannot differ.
- Routes under `/api/v1/udhari`: list, account, statement, payment, reverse, terms, waive, write-off, recover.

## 10. Build order

| Stage | Contents | Done when |
|---|---|---|
| 8-fix | Breakdown crash | Tab opens in a browser for every kind of account |
| 8A | F1 to F7, F10, F11, F14: money rules | Each tried case is an automatic test |
| 8B | Reversal, correct breakdown (F12, F13, F15), receipt, statement | Rows add up; reversal restores exactly |
| 8C | New list and account page | Phone and computer widths |
| 8D | Terms history (F9), cheque, instalments, follow-up list, suggestions | |

## 11. Choices for you (recommended in brackets)
1. Extra money received: (keep as customer advance) or give back.
2. A rate change: (from today) or from the start.
3. Round-off staff may waive: (up to ₹10).
4. Cheques: (add with pending and bounced) or remove the option.
5. Instalments: (include in 8D) or leave out.
