# Part 10 plan: girvi, combined cover, vendor girvi, udhari, customer search, orders, alerts and drafts

Date: 30 Dec 2026. **Plan only, no app code changed.** "Tried" means reproduced on a throwaway copy with made-up records. "Read" means seen in the code. "Live" means counted in your real records, without changing them.

Screens: `mockups/2026-12-30-part10.html` (made-up figures).

Bills, receipts, counter steps and buying back pledged ornaments are in **`2026-12-30-part10b-documents-and-counter-steps.md`**. Where each piece is kept is in **`2026-12-30-part10d-stock-places.md`**.

Contents: 0 faults to fix first · 1 girvi figures · 2 combined cover · 3 girvi screens · 4 new girvi form · 5 girvi money actions · 6 vendor girvi · 7 udhari · 8 customer search · 9 orders · 10 dashboard, alerts and stuck work · 11 saved drafts · 12 how modules connect · 13 data changes · 14 build order · 15 choices.

---

## 0. Faults to fix first

These lose or misstate money, or hide records. They come before any new screen.

| # | Fault | How known | On your records today |
|---|---|---|---|
| F1 | Girvi leverage counts principal only. A loan showed **65%** when principal plus interest was **88.2%** of the metal value | Tried | Every open girvi |
| F2 | Money taken from a customer when recalling a packet from a vendor is **never taken off** what they owe | Tried: ₹10,000 taken, due unchanged | None taken yet |
| F3 | A vendor lot **closes while its interest is unpaid** | Tried | 4 closed lots; each had principal and some interest paid. Whether interest was paid in full is not checked |
| F4 | One packet can be released from a vendor lot for **₹1**, and the lot closes | Tried | As above |
| F5 | A vendor lot with two or more girvi writes a word too long for its field. Your database silently cuts it; a stricter one refuses the save | Tried, Live | 3 packets hold the cut word |
| F6 | A girvi already released to the customer can still be pledged to a vendor | Tried | None open |
| F7 | Auction charges **no interest**, so the surplus owed back to the customer is too high by that amount (₹8,216.80 in the test). No screen pays that surplus out | Tried, Read | No auctions yet |
| F8 | Delivering an order: the unpaid balance becomes udhari without asking (₹1,55,000 in the test); an order with no price makes a ₹0 bill; the bill says ₹6,870 a gram whatever the rate was; no cost is kept | Tried | 1 order delivered: check its bill |
| F9 | Karigar labour you pay is never entered in the cash book | Tried | 1 job card has labour with no cash entry |
| F10 | A wrong girvi receipt or vendor payment **cannot be reversed** | Read | |
| F11 | Girvi list shows only the newest 20; customers 50; orders 100. No next page | Tried (girvi), Read | 14 girvi, 8 customers: not yet reached |
| F12 | The "Overdue" filter shows nothing, because no one marks a girvi overdue | Tried, Live | **5 of your 12 open girvi are past due** |
| F13 | Search: a customer result opens the list, not the person; a girvi or order result opens the list and ignores which one; cash results come from an old unused table; `+91…`, spaced numbers and words in another order find nothing | Tried, Read | |
| F14 | Vendor girvi form opens with a made-up vendor name, and vendors are typed as free text | Read, Live | 5 different names typed, 1 vendor saved |
| F15 | No screen adds up one customer's girvi and udhari together. The calculation meant for it returns zero and is unused | Tried | 2 customers have 2 or more open girvi |
| F16 | The server **releases all ornaments of a loan nobody has paid** if asked, from the dashboard queue or the ticket. The screens show the button only after payment, so nothing stops a wrong call | Tried | None found |
| F17 | A released loan with no hand-over recorded says "Ornaments Handed Over" on its ticket and is missing from the hand-over queue. Search says "Ready for handover" even after hand-over | Read, Live | **2 released loans have no hand-over recorded: check their packets** |
| F18 | Alerts never clear when the matter is settled: a fully paid udhari stayed open | Tried | 4 open, last refreshed 28 Dec |
| F19 | "Acknowledge" makes an alert vanish from all three tabs | Tried | |
| F20 | "Resolve" brings the alert back at the next check, and resolving it a second time fails | Tried | |
| F21 | The bell and the Alerts page stop at 50 (62 were open in the test). Checks stop at 300 girvi and 200 udhari | Tried, Read | Not yet reached |
| F22 | The "Stuck work" check **crashes every time** and the screen says nothing. Its rows never close and cannot be closed | Tried | 4 open rows |
| F23 | Tray differences raise no alert and the new day close no longer shows open alerts: **both from my Part 9 change**. The cash-difference alert reads a table nothing writes, which was already so | Read | |
| F24 | Staff logins see vendor-due alerts | Tried | |
| F25 | Saved drafts cannot be opened from the drafts page, show code names, and an empty one is left behind after saving. "Clear all" does not ask. Drafts stay on one device and are not per person | Tried, Read | |
| F26 | The girvi ticket given to the customer prints the value of every ornament | Read | Every ticket printed |
| F27 | No receipt for girvi interest or part payments, and none offered after a new loan. More paper faults: part 10b, section 1 | Read | |
| F28 | Shop stock has no recorded place; a stock count expects every piece whatever place you chose | Read | 1 stock record in hand |
| F29 | Nothing moves a girvi ornament; the move function leaves its place unchanged, and place totals add every past move | Read | 15 ornaments held, 2 with no place |

---

## 1. Girvi figures: one definition used everywhere

| Name | Meaning |
|---|---|
| Value | Net weight × purity × rate, for ornaments still held |
| Lent | Principal still open |
| Interest | Interest due today (same calculation as redemption) |
| Due | Lent + Interest |
| **Leverage** | **Due ÷ Value** (the main meter) |
| Lent % | Lent ÷ Value (small second mark on the meter) |
| Limit | Your "warn when lending more than" setting |
| Room | Limit × Value − Due. Negative means over |
| Price fall you can take | 1 − Due ÷ Value |
| Months to limit | How long until Due reaches the limit if nothing is paid |

One meter, one look, on the list, the ticket, the customer page, the new-loan form and vendor girvi:

- **Safe**: more than 10 points under the limit.
- **Near**: within 10 points.
- **Over**: above the limit.
- **Under water**: due is more than the metal is worth.

Each band has a word and a symbol, not colour alone. Tapping the meter shows the sum behind it:

```
22K chain   12.000 g × 91.6% × ₹7,000            = ₹76,944
Principal                                          ₹50,000
Interest 500 days, 2%, yearly compounding          ₹17,828
Due                                                ₹67,828
Leverage  67,828 ÷ 76,944                          88.2%   (limit 65%, over by ₹17,814)
```

**Rate used.** The girvi rate if you have set one, otherwise today's market rate. The screen says which, with the date of the rate.

---

## 2. Combined cover: all of one customer's girvi together

**Updated:** udhari is now counted inside the combined meter. The full sum, the answer "can we lend more?" and every case are in **`2026-12-30-part10c-customer-360-lending-room.md`**, which applies where the two differ.

### 2.1 How it is worked out

Add all values and all dues, then divide. **Averaging the percentages is wrong:**

| Ticket | Value | Due | Leverage |
|---|---|---|---|
| A | ₹1,00,000 | ₹40,000 | 40% |
| B | ₹20,000 | ₹18,000 | 90% |
| **Combined** | **₹1,20,000** | **₹58,000** | **48.3%** (not 65%) |

At a 65% limit, combined room = ₹78,000 − ₹58,000 = **₹20,000**. Ticket by ticket it would be ₹25,000 on A while B stays over.

The combined view also shows: average interest rate weighted by principal, interest running per month, the earliest due date, tickets over limit, ornaments with a vendor, and udhari.

### 2.2 Giving more money against it

Type the amount wanted. The app shows where it can go and what each choice does to the meter:

1. **New ticket with new ornaments** (usual).
2. **Top up a ticket** that has its own room; the one with most room is suggested.
3. **Against combined room, with no new ornaments**: only if the customer has agreed to combined cover (2.3).
4. **Set off udhari**: part of the new money clears old udhari. One screen, two ledger lines, one receipt.

Most you can give = Limit × (held value + new ornaments' value) − all dues, udhari included. It is a warning, never a block, as now.

### 2.3 Customer's agreement

One box on the customer, with the date, and words printed on the ticket: "Ornaments on any of my tickets may be held against dues on all of them."

| | Without agreement | With agreement |
|---|---|---|
| Combined figure | Shown for your information | Shown and used |
| Releasing or closing a ticket | Judged on that ticket alone | Warns if the rest would go over the limit |
| Top-up without new ornaments | Not offered | Offered |

Without a signed agreement you may not be able to keep one ticket's ornaments for another ticket's dues, which is why the app keeps the two cases apart.

### 2.4 Actions across tickets

- **One payment, many tickets.** Enter the amount; the app splits it (oldest overdue first; or all interest first; or highest rate first; or your own split), shows each ticket before and after, gives one receipt.
- **Release an ornament.** "To give back the bangle, collect at least ₹X", from the ticket alone or the combined cover.
- **Merge tickets** into one new ticket: old ones close as "merged", dues carry over, history stays.
- **Move udhari into girvi.** Customer leaves ornaments against old udhari: no cash moves, udhari closes by a transfer line, a girvi opens.
- **Shortfall after auction** can be carried to udhari, or set against a surplus on another ticket if agreed.
- **Rate fall alert**: customers whose combined leverage crosses the limit at today's rate, on the dashboard.

### 2.5 Where the combined figure appears

| Place | Shows |
|---|---|
| Customer 360 | Meter with udhari counted, room, per-ticket bars |
| Girvi list | One row per customer |
| Girvi ticket | "This customer: 3 tickets, combined 48%" |
| New girvi form | Room available before you type |
| Billing on udhari | Udhari due, girvi cover, standing |
| New udhari | Same |
| Search result and customer picker | Due now, tickets, late |
| Dashboard | Customers over limit |
| WhatsApp and statement | Ticket-wise and combined |

---

## 3. Girvi screens

### 3.1 Tabs

| Tab | What is on it |
|---|---|
| **To do** | Past due, due in 30 days, over limit, paid and waiting to be handed back, recalls from vendors, notices to send |
| **Customers** | One row per customer: combined meter, due, tickets, next due date, flags |
| **Tickets** | Every loan, open or closed |
| **Ornaments** | Every piece held: where it is (locker, tray, vendor), seal, photo |
| **Money** | Every girvi receipt and payout, by day, with totals |
| **Calculator** | As now |

### 3.2 Large lists (used by girvi, udhari, customers, vendor lots and orders)

- Search, filters and sorting run on the server over **all** records; 50 to a page; totals cover everything filtered.
- Filters: status, leverage band, due date range, amount range, metal, locality, vendor-held, has udhari.
- Sort: highest due, highest leverage, most days late, newest, name.
- **Saved views** ("Over limit, Sadar area").
- **Choose what to show**: tick the figures each row carries (due, principal, interest, value, room, weight, rate, phone, locality, last payment, last contact). Comfortable or compact rows. Remembered per person.
- Phone: cards; search stays at the top. Computer: table with sticky headings.
- Select several: send reminders, print, export.

### 3.3 One ticket

Top: due today, principal, interest, value, leverage meter, days to due date. Then:

| Tab | Contents |
|---|---|
| **Account** | Every event in order (given, interest, payment, top-up, release, waiver, reversal) with principal and interest open **after each line**. Reverse from the line, with a reason |
| **Interest** | From, to, principal, rate, months, interest, paid; change the date to see the figure on another day; compare simple and compound |
| **Ornaments** | Photo, gross, stone, net, purity, value then and now, place |
| **Vendor** | Which lot, since when, what it costs you, recall button |
| **Papers** | Ticket, receipts, notices, print history |
| **Contact** | Calls, promises, next follow-up |

### 3.4 Suggestions the app makes

Plain sentences with a button, each saying why:

- "Interest of ₹4,200 is unpaid for 8 months. Ask for it before it compounds on 14 Feb."
- "Reaches the limit in about 3 months at this rate."
- "This customer has ₹18,000 room; ₹5,000 udhari could be set off."
- "Past due 40 days, no contact logged."
- "Gold has risen: ticket has ₹22,000 more room than when given."

They never act on their own.

---

## 4. New girvi form

### 4.1 Five steps, one screen each on a phone

1. **Customer.** Search or add. Shows at once: open tickets, combined room, udhari, late, standing, ID on file.
2. **Ornaments.** One card each: name, photo, gross, stone, net, purity (or touch), HUID, condition, locker or tray. Value updates as you type. "Same again" copies a card.
3. **Amount and terms.** Three suggested amounts (cautious, usual, maximum) with their leverage; rate, method, due date, minimum months, interest taken in advance, charges.
4. **Pay out.** Cash, UPI, bank in any split; set off udhari; warns if the drawer is short.
5. **Check and save.** Ticket preview; print; WhatsApp.

Typing is kept as a draft. Saving twice makes one ticket.

### 4.2 Cases

| # | Case | What happens |
|---|---|---|
| N1 | New customer | Added in step 1; ID and photo asked, rules in Settings decide what is compulsory |
| N2 | Existing customer with open tickets | Choose: new ticket, or add to a ticket |
| N3 | Same ornaments being renewed | Pre-filled from the old ticket; old one closes as "renewed" |
| N4 | Someone else brings the ornaments | Owner and person present both recorded |
| N5 | Under 18 | Warning; guardian recorded |
| N6 | No ID | Allowed or refused as Settings say; flagged |
| N7 | Blocked or risk customer | Shown in red with the reason; owner PIN to continue |
| N8 | No rate today | Ask to set it, or use a dated older rate and say so |
| N9 | Gold and silver together | Valued at their own rates; rate of interest per metal or one agreed |
| N10 | Purity not known | Record test method; value at the tested figure |
| N11 | Heavy stones or wax | Stone weight taken off, shown |
| N12 | Same HUID or ornament already held | Refused with a link to that ticket |
| N13 | Back-dated (old paper ticket) | Entered as opening record; no cash moves today |
| N14 | That day is closed | Goes by your day setting |
| N15 | Drawer short | Warns; switch to bank or UPI |
| N16 | Above the limit | Warns with the figure; reason recorded |
| N17 | No interest | Allowed; printed as such |
| N18 | Interest for first months taken now | Entered as received |
| N19 | Processing or packing charge | Separate line, counted as income |
| N20 | Rounded or haggled amount | Free entry |
| N21 | Packet seal | Number unique; printed |
| N22 | May we place it with a vendor? | Yes or no, dated; checked by vendor girvi |
| N23 | Combined cover agreement | Asked if the customer has more than one ticket |
| N24 | Nominee | Name and phone |
| N25 | Phone goes off half way | Draft offered on return |
| N26 | Internet drops at save | Says not saved; keeps everything; no double |
| N27 | Wrong entry found after saving | Cancel the ticket with a reason, same day or with owner PIN; cash and books reversed |

---

## 5. Girvi money actions: every case

| Case | Treatment |
|---|---|
| Interest only | Receipt; principal unchanged |
| Part payment | Interest first unless chosen otherwise; interest afterwards runs on the lower principal |
| Principal only | Allowed; unpaid interest stays and is shown |
| Full release | All dues or a discount with approval; then hand-over step |
| Release some ornaments | Shows the least to collect; warns if the rest is short |
| Top-up | New line at today's rate; meter before and after |
| Renewal | Interest paid or added to principal (owner); new due date |
| Waiver | Reason and approval; counted in profit as given up |
| **Reversal of any receipt** | Restores exactly; both lines stay visible |
| Paid more than due | Kept as advance, or returned |
| Lost ticket | Declaration and ID, then normal release |
| Customer has died | Nominee or heir with papers |
| Payment by someone else | Name recorded |
| Ornament damaged or lost with you | Recorded; settled against dues with owner approval |
| Not claimed after release | Reminder; storage note |
| Overdue | Notices at your intervals, each dated and printable |
| Auction | Only after notices; **principal, interest and costs** taken first; surplus listed and paid to the customer from a screen; shortfall to udhari or written off |

---

## 6. Vendor girvi

### 6.1 What it must become

| Part | Change |
|---|---|
| Vendors | Saved vendor records only (name, rate, method, lending %, minimum months, notice days, credit limit), with an account page |
| Lot | One receipt from a vendor, with one or many packets |
| Packet | One girvi ticket (or chosen ornaments of it) inside a lot, with its own share of the money |
| Recall | Its own record with dates and stages (today it is kept inside the activity log) |
| Money | Every payment reversible; interest never forgotten |

### 6.2 Rules

1. A packet's **pay-off** = its share of principal still open + its share of interest.
2. A packet leaves a lot only when its pay-off is paid, or the vendor agrees to move that amount onto the remaining packets (recorded).
3. A lot **closes only when principal and interest are paid**, or the difference is written off with a reason.
4. Only open girvi with the customer's consent can be sent.
5. A girvi with a vendor cannot be handed to the customer until received and checked.
6. Money taken from the customer for a recall is **their payment**: it reduces their girvi dues, or is refunded if cancelled.

### 6.3 Figures the app works out

- **Your margin on a packet** = interest the customer has run up since it was sent − interest the vendor has run up on its share. Real dates, not a monthly guess.
- **Room with a vendor** = vendor's lending % × packet value − amount taken.
- **Which packets to send** (suggestion): consented, open, not due soon, low leverage, higher customer rate, unlikely to be redeemed soon. Shows expected monthly margin for each.
- **Which vendor**: cheapest rate with room under their limit.
- **Warnings**: vendor rate not below customer rate; vendor amount above what the customer owes; vendor's due date before the customer's; vendor's value cover short after a price fall.

### 6.4 Cases

| # | Case | What happens |
|---|---|---|
| V1 | One ticket, one vendor | Lot with one packet |
| V2 | Many tickets, one payment from vendor | Split by value or by hand; adds up to the paisa |
| V3 | Only some ornaments of a ticket go | Packet lists them; the rest stay in the locker |
| V4 | Vendor pays less than asked | Shortfall shared and shown |
| V5 | Vendor deducts fee or first month's interest | Recorded as cost, not as a smaller loan |
| V6 | Paid in cash and bank | Split |
| V7 | Monthly interest to vendor | One tap from the lot; reminder |
| V8 | Part of principal returned | Interest runs on the rest |
| V9 | Vendor lends more on the same lot | New line with its own date and rate |
| V10 | Customer wants one packet back by a date | Recall: requested → paid → on the way → received and checked → customer told → handed over |
| V11 | Customer pays first, then you pay the vendor | One guided screen; both sides recorded |
| V12 | Recall cancelled | Advance stays on their account or is refunded |
| V13 | Packet comes back short or seal broken | Weigh, record claim; hand-over locked |
| V14 | Vendor is late returning | Days late shown; follow-up |
| V15 | Swap one packet for another | Both sides move in one entry; money difference settled |
| V16 | Move a lot from one vendor to another | Pay-off and new lot in one screen |
| V17 | Vendor renews with interest added | New principal; old lot closed as renewed |
| V18 | Vendor changes the rate | From a date; past unchanged |
| V19 | Vendor wants money after a price fall | Alert, with packets that could be swapped or paid off |
| V20 | Vendor sells the packets | Loss recorded; customer's ticket flagged for settlement |
| V21 | Vendor's figure differs from yours | Record both, reason, approval |
| V22 | Statement check | Tick lots and payments against the vendor's book |
| V23 | Wrong entry | Reverse with reason |
| V24 | Customer's ticket is auctioned while with vendor | Refused until the packet is back |
| V25 | Vendor stops business | Bulk recall list with total to pay |

### 6.5 Screens

**Lots**, **Packets** (where is each and for which customer), **Recalls** (a board by stage), **Vendors** (account, statement), **Margin** (earned and paid, by month and vendor).

---

## 7. Udhari

Money rules were rebuilt in Part 8. This adds what Part 8 left and what large numbers need.

### 7.1 Screens

| Tab | Contents |
|---|---|
| **To collect** | Late, due today, due this week, promises due, with call and WhatsApp |
| **Customers** | One row per customer: total due, bills, oldest, last paid, standing, girvi room |
| **All udhari** | Each entry, with the large-list tools of 3.2 |
| **Receipts** | Every payment by day; reverse from here |

Customer udhari page: running account (given, paid, interest, waiver, reversal, balance after each), bills with their items, terms history, promises.

### 7.2 New functions

- **One payment across many udhari** (oldest first, or chosen), one receipt.
- **Instalments**: schedule, next due, missed count, reminder.
- **Follow-up promises**: date and amount; broken ones listed.
- **Reminders in bulk**, one message per customer with the total.
- **Set off** against advance, metal held, old gold brought, or new girvi money.
- **Move to girvi** (2.4).
- **Collection list by locality** for a round.
- Guarantor, signed note, three-year limitation warning (already there) in one place.

### 7.3 Standing (a suggestion, never a block)

| Standing | When |
|---|---|
| Stop | Anything more than 90 days late, or girvi under water |
| Watch | Anything late, or under 70% paid on time, or over their credit limit |
| Good | Otherwise |

The reasons are always shown beside the word. The owner can override it for a customer.

### 7.4 Cases added to Part 8's list

Udhari from a bill that is later returned or cancelled; bill partly returned; same customer entered twice (merge moves everything); customer pays without saying which; pays more than all dues; pays by cheque that bounces after being split; family member pays; dispute on one entry (hold it, keep collecting others); moving an entry to the right customer; old book balances; interest agreed later; settling for less.

---

## 8. Customer search

### 8.1 One search, used everywhere

Today there are at least four different customer pickers, a header search and a search page, each matching differently. One service replaces the matching, and one picker replaces the four.

### 8.2 Matching

| Typed | Finds |
|---|---|
| `+91 90000 00001`, `00001` | Phone, however it was stored; last digits |
| `ramesh sharma`, `sharma ramesh` | All words, any order |
| Hindi or English | Both name fields |
| `s/o mohan`, locality | Relation and place |
| `GIR-…`, `CR-…`, `RPL-…`, `GST-…`, `ORD-…`, tag, HUID, seal, cheque, UPI ref | Opens that record directly |
| Spelling slip | Close matches, marked "did you mean" |

Order: exact number, exact phone, phone ending, name starts with, all words, contains; then recent visitors and those with dues first.

### 8.3 What a result lets you do

A customer row shows photo, name, relation, place, phone, **due now, open girvi, udhari late, standing**, last visit. Buttons: Open · New bill · Take payment · New girvi · New order · Call · WhatsApp.

- Arrow keys and Enter on a computer; recent searches and recently opened on empty.
- Scan a barcode or ticket to open it.
- "See all" opens a full page with filters and pages.
- "Add new customer" carries over what you typed, and warns of likely duplicates.
- Every result type opens that exact record (bill, ticket, udhari, lot, order, item, cash entry).

---

## 9. Orders

### 9.1 Stages

`Booked → Design agreed → With karigar → Received → Hallmark or polish → Ready → Delivered` (or `Cancelled`). A stage can be skipped. Each move is dated. View as a list or as a board; late ones in red.

### 9.2 Screens

| Tab | Contents |
|---|---|
| **To do** | Late, due in 7 days, ready and not collected, waiting for design approval |
| **Orders** | Board or list, large-list tools |
| **Karigars** | Each one's metal in hand (grams), money owed, loss allowed against actual |
| **Delivered** | With profit (owner) |

**New order**, in four steps: customer → piece (photos, weight range, purity, size, stones) → price (rate fixed now or at delivery; same calculation as billing: metal, wastage, making, stones, GST; editable agreed price) → advance (cash, UPI, old gold, their own metal with its value) and dates.

### 9.3 How it connects

- Metal given to a karigar **leaves stock** and appears in their account; what comes back returns to stock.
- Loss is judged against the **karigar's** allowed loss, not the wastage charged to the customer.
- Labour paid goes to the cash book.
- **Deliver opens the billing screen** already filled: final weight, rate, stones, making, advance, customer's metal. You choose how the balance is paid; udhari only if you pick it.
- Cost = metal + karigar labour + stones, so profit is known.

### 9.4 Cases

| # | Case | What happens |
|---|---|---|
| O1 | Price fixed at booking | Rate locked and printed |
| O2 | Rate at delivery | Estimate now, final at delivery |
| O3 | Part of weight's rate locked by advance | Locked grams and open grams shown |
| O4 | Customer gives own gold | Tested, fine weight credited, printed |
| O5 | Old gold as advance | Voucher and value |
| O6 | Final weight outside agreed range | Warn; customer approval noted |
| O7 | Customer changes design | New version with price change |
| O8 | Several pieces in one order | Each with its own stage |
| O9 | Part delivery | Bill that piece; rest stays |
| O10 | Karigar loses more than allowed | Recorded against him; deduct from labour or carry |
| O11 | Karigar changed half way | Metal returned and reissued |
| O12 | Piece rejected | Back to karigar, reason |
| O13 | Made from shop stock instead | Pick the item; order closes to that bill |
| O14 | Customer cancels | Refund, kept amount, metal returned; printed voucher |
| O15 | Not collected | Reminders; days waiting |
| O16 | Repair or polish | Short form: their piece in, weight, charge, piece out |
| O17 | Extra advance later | Receipt |
| O18 | Delivery date moved | New date, reason, message |
| O19 | No price agreed | Cannot deliver until priced |

---

## 10. Dashboard, alerts and stuck work

### 10.1 Why it fails today

Four separate lists answer "what needs me?": the dashboard to-do, the hand-over queue, Alerts and Stuck work. Each has its own rules, its own "later", and its own numbers (on the same test data: to-do 62, alerts 62, stuck work 112). Alerts and Stuck work are refreshed only by a button or a scheduled job. Links open a module's front page, not the record.

### 10.2 One list, worked out live

- **One set of rules** reads the real records. Nothing about the matter is copied, so it cannot go stale.
- Only what **a person does** is stored: later until a date, who is handling it, a note, the call outcome, a promise, dismissed with a reason.
- An item **goes away by itself** when its cause is gone.
- **Dashboard**: the summary. **Alerts**: the whole list. **Stuck work**: the same items that are past their time limit with no action. One source, three views.

### 10.3 How urgent

| Level | Meaning | Example |
|---|---|---|
| **Now** | Money or goods at risk | Girvi under water; packet short; books not balancing |
| **Today** | Due or promised today | Udhari due; vendor interest; hand-back waiting |
| **Soon** | Within your lead time | Girvi due in 30 days |
| **Tidy** | Records to complete | No cost, no HUID, no phone |

Order inside a level: amount at risk, then days late. Each item says why it is there.

### 10.4 Every rule

| Group | Raised when | Clears when |
|---|---|---|
| **Collect** | Udhari due today or late (1–7, 8–30, 31–90, over 90 days) | Paid or written off |
| | Instalment missed; promise not kept | Paid, or new date agreed |
| | Girvi due soon or past due | Paid, renewed or released |
| | Girvi over limit or under water, per ticket and combined | Back inside the limit |
| | Girvi interest unpaid for your chosen months | Interest paid |
| | Cheque bounced; cheque to deposit; UPI not arrived after 2 days | Settled |
| | Order ready and not collected | Delivered |
| **Pay** | Vendor interest due; vendor lot due | Paid |
| | Wholesaler payment or metal not covered | Settled |
| | Karigar labour owed; auction surplus owed to a customer; advance to refund | Paid |
| **Goods** | Girvi paid and not handed back | Handed back |
| | Recall asked and not moving; packet back and not checked | Stage moves |
| | Jangad, memo, karigar, refinery or hallmark batch late | Returned or settled |
| | Tray difference to approve; piece missing; stock below zero | Approved or corrected |
| **Shop** | Rate not set; day not opened; earlier day not closed | Done |
| | Books do not balance; tamper check fails; backup old | Fixed |
| | Shop address or GSTIN missing; repeated failed sign-ins | Done or seen |

### 10.5 What happens next (follow-up steps)

Each matter has steps with gaps you can change. The app shows the next step, records what happened and sets the next date.

| Matter | Steps |
|---|---|
| Udhari late | Message on the day → call after 3 days → call and take a promise after 7 → visit after 30 → owner decides after 90 |
| Girvi past due | Message → call at 7 days → first notice at 15 → second at 30 → final at 60 → owner: renew or auction |
| Vendor recall | Ask → chase after 1 day → owner after 2 |
| Order not collected | Message when ready → call after 7 days → owner after 30 |

**Call outcomes:** paid · promised (date, amount) · asked for time · no answer · wrong number · disputes it. Each one sets when the item returns.

### 10.6 Handling hundreds of entries

- **Grouped first**: "Udhari late: 143 · ₹18,40,000". Open a group for its list, with search, filters (days late, amount, locality, who is handling, last contacted), sorting and pages.
- **By customer**: one person, one card with all their matters, so one call covers them.
- **One at a time**: a calling mode that shows one customer, Call and WhatsApp, record the outcome, next.
- Select many: message, later, give to a staff member, print a round list.
- Counts and totals come from the server; the screen never loads everything.
- The bell counts only **Now** and **Today**.

### 10.7 Dashboard

On the Today tab: the five most urgent, then four group tiles (Collect, Pay, Goods, Shop) with counts and totals, then "See all". The long to-do list and the four hand-over columns become these.

### 10.8 Cases

| # | Case | What happens |
|---|---|---|
| A1 | Paid in full | Item gone |
| A2 | Part paid | Amount updates; steps continue |
| A3 | One customer, six matters | One card |
| A4 | Put off, then gets worse | Comes back at once |
| A5 | Dismissed with a reason | Stays away unless the figures change; listed under Dismissed |
| A6 | Two people on the same one | Shows who is handling |
| A7 | No phone number | Says so; button to add it |
| A8 | Promised | Hidden until the date; then "promise not kept" |
| A9 | Disputed | Held and shown to the owner |
| A10 | Gold falls and many go over limit | One group with the total, reviewed together |
| A11 | Record cancelled or merged | Item follows or goes |
| A12 | Shop closed that day | Shown the next open day |
| A13 | Staff login | Only the groups their role may see |
| A14 | No internet | Last list, with its time |
| A15 | A rule fails to run | Says which one, in red; never silently empty |
| A16 | First day, long backlog | Review screen to set follow-up dates in bulk |
| A17 | Done by mistake | Undo; history kept |

---

## 11. Saved drafts

### 11.1 What it must do

- Each draft in plain words: "New girvi · Sample Devi · 3 ornaments · ₹42,300 · 10 minutes ago".
- **Continue** opens that form filled in. **Discard** can be undone.
- Kept only once something is typed; removed when saved; never blank.
- **Yours**: each login sees its own. **Follows you** from phone to computer, and works without internet until it can copy over.
- Every long form has it: girvi, bill, udhari, order, customer, vendor lot, add many, cash entry, day count, settings.
- A note on the form and a count on the menu: "2 unfinished".

### 11.2 Cases

| # | Case | What happens |
|---|---|---|
| S1 | Tab closed or phone off | Offered on return |
| S2 | Two half-done girvi | Both listed |
| S3 | Same draft open on two devices | Newest wins; the other is told |
| S4 | The record changed meanwhile (piece sold, loan closed, rate changed) | Shows what changed before you continue |
| S5 | Yesterday's drawer count | Ignored, not offered |
| S6 | Old draft after an app update | Opens what still fits; says what did not |
| S7 | Already saved on another device | Draft removed |
| S8 | Old drafts | Expire after 30 days, with notice |
| S9 | Shared phone | Cleared at sign-out if you choose |
| S10 | Discarded by mistake | Undo |

Bill estimates stay separate, under Billing.

---

## 12. How the modules connect

### 12.1 One customer account

One service answers "what does this customer owe and what do we hold for them": girvi tickets, combined cover, udhari, advance, metal held, orders, open bills, standing. Customer 360, search, pickers, billing, girvi, udhari, orders and dashboard all ask it. No screen adds these up itself.

### 12.2 What each event updates

| Event | Cash and books | Customer account | Also |
|---|---|---|---|
| Girvi given or topped up | Payout | Due, cover | Ornament places, to-do |
| Girvi receipt or reversal | Money in or out | Due, cover | Vendor recall stage |
| Sent to or back from vendor | Loan in or repaid | Where ornaments are | Margin |
| Udhari given, paid, moved to girvi | As now | Due, standing | Follow-ups |
| Bill on udhari | Sale | Due | Girvi room shown at billing |
| Order advance, delivery, cancel | Advance, sale, refund | Advance, due | Stock, karigar account |
| Metal to or from karigar | Stock account | | Karigar account |
| Any of these | | Search index | Activity log |

### 12.3 Daily work

Dashboard and day close take: girvi past due and over limit, vendor interest due, recalls, udhari promises, orders due, karigar metal outstanding.

---

## 13. Data changes

Additions only, so the version running keeps working while the database is updated.

| Change | For |
|---|---|
| Customer: combined-cover agreement and date, standing override | 2 |
| Girvi ornament: photo, HUID | 4 |
| Girvi: vendor consent, seal, nominee, charges as fields (now typed into the notes) | 4 |
| Receipt and reversal links for girvi and vendor payments | 5, 6 |
| Recall record; vendor lot field widened | 6 |
| Udhari instalments | 7 |
| Customer search key kept up to date, with an index | 8 |
| Order: karigar record, pieces, stages, versions, cost | 9 |
| Follow-up state: later, handler, note, outcome, promise, dismissed; old alert and stuck-work tables retired | 10 |
| Drafts: per person on the server | 11 |

---

## 14. Build order

Each stage is shown to you and goes live only when you say so.

| Stage | Contents | Done when |
|---|---|---|
| **10A** | F1 to F14, F16, F17, F22, F23, F26, F27 | Each tried case is an automatic test that now passes |
| **10M** | Places at any depth and dabbas, for stock and girvi (part 10d); fixes F28, F29 | P1 to P28 and Q1 to Q20 as tests |
| **10B** | Customer account service, combined cover, one meter, "can we lend more?" (part 10c) | Worked examples match; every place in 2.5 shows the same figure |
| **10K** | All bills and receipts (part 10b) | No shop-only field on a customer copy |
| **10L** | Buying back pledged ornaments (part 10b, section 6) | B1 to B12 as tests |
| **10C** | Large-list tools and saved drafts | 1,000 made-up rows stay quick on a phone; S1 to S10 |
| **10D** | One list for dashboard, alerts and stuck work (F18 to F21, F24) | 10.4 rules and A1 to A17 as tests |
| **10E** | Girvi tabs and ticket | The large-list tools on every girvi list |
| **10F** | New girvi form and money actions | N1 to N27 and section 5 as tests |
| **10G** | Vendor girvi | V1 to V25; vendor account matches the books |
| **10H** | Udhari screens and functions | 7.2 and 7.4 |
| **10I** | Search and one picker | The table in 8.2 as tests |
| **10J** | Orders and karigar | O1 to O19; metal adds up |

Still unbuilt from Part 9 (listed in `docs/00_PROGRESS.md`) stays separate unless you want it added.

---

## 15. Choices for you (recommended first)

1. Combined cover: **used only where the customer has agreed, shown for information otherwise** / always used.
2. Rate for leverage: **girvi rate if set, else market** / always market.
3. Udhari: **counted inside the combined meter** (decided: you asked for this).
4. Top-up with no new ornaments, against combined room: **allowed with agreement** / never.
5. One payment over many tickets: **oldest overdue first** / all interest first / highest rate first.
6. Vendor lot closes: **only when principal and interest are settled** / on principal.
7. Past closed vendor lots: **I list what each shows unpaid for you to compare with the vendor's slips** / leave them.
8. The 1 delivered order and its job card: **I show you its bill and labour so you can correct them** / leave them.
9. Order delivery: **through the billing screen** / a short delivery form.
10. Customer standing visible to: **owner and manager** / everyone.
11. Alerts and Stuck work: **one page with tabs** / two menu entries.
12. Follow-up steps: **start with those in 10.5 and adjust in Settings** / you set them first.
13. Drafts: **follow you between devices** / stay on the device.
14. Shared phones: **clear drafts at sign-out** / keep them.

### Until these are fixed

- Vendor girvi: check a lot's interest against the vendor's slip before closing it.
- Take recall money as an ordinary girvi part payment, not inside the recall box.
- Do not use "Deliver to sale" on an order; make the bill on the billing screen.
- Do not rely on the bell, Alerts or Stuck work; the dashboard to-do list is worked out live.
- Check the two released loans with no hand-over recorded against the packets in the locker.
- The girvi ticket prints ornament values: cross them out or do not hand that copy over.
- To buy pledged ornaments from a customer, follow part 10b, section 6.5.
