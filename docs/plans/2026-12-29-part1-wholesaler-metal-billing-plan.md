# Part 1 plan: Wholesaler metal (bhav katna), billing from stock, metal position, menus

Date: 29 Dec 2026. Status: **plan only, no app code changed.** Waiting for your answers in section 12.

Parts 2 (Customer 360) and 3 (bills, receipts, Khata 360) are noted at the end and get their own full plans.

---

## 1. What is wrong today (found by reading the code)

| # | Problem | Effect on you |
|---|---|---|
| 1 | Adding stock keeps the wholesaler's name as plain text only | No record of grams or rupees owed to him |
| 2 | No screen records a wholesaler bill. The server part exists, but nothing calls it | You cannot start a metal account at all |
| 3 | The Rate Cut Queue saves the rate but writes nothing in the accounts | Books do not move when you cut a rate |
| 4 | "Bhao Katna" on the Jangad page only changes item cost | No balance, no payment, no history |
| 5 | Paying a wholesaler from Cashbook is not linked to his grams or bills | His balance cannot be known |
| 6 | Paying by gold bar in the queue records a rate and a metal move, not a payment | His account stays unclear |
| 7 | Billing has "+ Custom Gold Item" and "+ Silver Article" | You can bill goods that are not in stock |
| 8 | Billing takes metal and purity from the screen, and purity can be edited | A stock item can be billed as something else |
| 9 | 24K gold is priced at the 22K rate. Every silver purity is priced at the 925 rate | Wrong bill amounts |
| 10 | Billing ignores the item's own making charge and uses fixed ₹450/g gold, ₹150/g silver, 5% wastage, ₹45 hallmark | Wrong bill amounts |
| 11 | Metal position shows girvi gold inside the "Wholesaler Memo-In" line, ignores grams you owe wholesalers, and shows made-up rates if none are saved | The screen cannot be trusted |

About #2 and #3: I said earlier that the accounts were connected for purchases. That was only true for the server part that no screen uses. The Rate Cut Queue, which you can actually open, is not connected.

---

## 2. The idea in plain words

Every wholesaler has **two balances**, kept separately for gold and silver:

1. **Grams balance** (fine metal you owe, rate not yet decided)
2. **Rupee balance** (money you owe: cut metal + making charges − payments)

- Receiving goods adds **grams** (and making charges in **rupees**).
- **Bhav katna** moves some grams into rupees at that day's rate.
- Paying **cash or bank** lowers rupees.
- Paying **gold or silver** lowers grams.
- Nothing is ever edited or deleted. A mistake is fixed by a reverse entry with a reason.

Balances may go below zero. That means you have paid in advance. There are no limits.

---

## 3. Every kind of entry

| Entry | Grams owed | Rupees owed | Your stock | Cash / bank |
|---|---|---|---|---|
| Receive goods, rate open | + fine grams | + making charges | items added | none |
| Receive goods, rate fixed same day | no change | + metal value + making | items added | none |
| Bhav katna (part or full) | − grams cut | + grams × cut rate | none | none |
| Pay cash / UPI / bank | none | − amount | none | money out |
| Cash for grams at today's rate (one button) | − grams | no change | none | money out |
| Pay gold against gold grams | − fine grams given | none | old gold or bullion out | none |
| Pay silver against silver grams | − fine grams given | none | silver out | none |
| Pay silver against gold account (or the reverse) | none, unless you then cut | − silver value at its rate | silver out | none |
| Pay metal against rupee balance | none | − metal value at agreed rate | metal out | none |
| Return goods to wholesaler | − fine grams of those items | − their making charges | items out | none |
| Discount or round-off by him | − grams or none | − rupees | none | none |
| Advance cash or metal before goods | grams go negative (metal) | goes negative (cash) | metal out if metal | money out if cash |
| Reverse any entry | opposite | opposite | restored | restored |

**Fine grams owed** = net weight × his touch. Example: 100 g net at 92% touch = 92 g owed. The stock still records the real purity (such as 91.6%). The touch is your deal with him.

---

## 4. A full month, with the books

The rates are made-up round figures, only to show the method.

| Day | What happens | Gold owed (g) | Rupees owed |
|---|---|---|---|
| 1 | Receive 100 g net, touch 92%, making ₹300/g. Day rate ₹10,000 | 92 | 30,000 |
| 10 | Cut 40 g at ₹10,200 | 52 | 4,38,000 |
| 12 | Pay cash ₹2,00,000 | 52 | 2,38,000 |
| 20 | Give 30 g old gold, tested 80% = 24 g fine | 28 | 2,38,000 |
| 25 | Give 500 g fine silver at ₹120 = ₹60,000 | 28 | 1,78,000 |
| 30 | Cut the last 28 g at ₹9,800 | 0 | 4,52,400 |
| 31 | Pay ₹4,52,400 by bank | 0 | 0 |

### 4.1 Accounts used

| Code | Account | New? |
|---|---|---|
| 1001 / 1002 | Cash / Bank | existing |
| 1003 / 1004 | Gold stock / Silver stock | existing |
| 1008 | Old metal stock | existing |
| 2001 | Wholesaler money payable | existing |
| 2101 | Wholesaler metal payable (rate open) | **new** |
| 3004 | Metal rate gain | existing |
| 4008 | Metal rate loss | **new** |

### 4.2 The entries (Dr = debit, Cr = credit)

The metal owed is carried at the **rate of the day it was received** (₹10,000 here). When you cut or give metal, the difference is your rate gain or loss.

| Day | Dr | Cr |
|---|---|---|
| 1 | Gold stock 9,50,000 | Metal payable 9,20,000; Money payable 30,000 |
| 10 | Metal payable 4,00,000; Rate loss 8,000 | Money payable 4,08,000 |
| 12 | Money payable 2,00,000 | Cash 2,00,000 |
| 20 | Metal payable 2,40,000 | Old metal stock 2,35,000 (what you paid for it); Rate gain 5,000 |
| 25 | Money payable 60,000 | Silver stock 58,000 (its cost); Rate gain 2,000 |
| 30 | Metal payable 2,80,000 | Money payable 2,74,400; Rate gain 5,600 |
| 31 | Money payable 4,52,400 | Bank 4,52,400 |

**Check:** both payables end at zero. Stock cost 9,50,000 − value given 9,45,400 = 4,600, which equals gains 12,600 − loss 8,000. The books tie.

This example becomes an automatic test in the app.

### 4.3 What the books then show

- **Wholesaler statement:** every line with date, grams, rate, rupees, and both running balances
- **Metal owed report:** grams per wholesaler, with age of each bill
- **"If you cut everything today":** rupee value at today's rate, and the change per ₹100 per gram. Shown only, never posted
- **Day book, trial balance, balance sheet:** include the entries above automatically
- **Rate gain / loss report:** per wholesaler and per month
- **Profit and loss:** cost of goods is posted at sale from the item's cost, so profit becomes real

---

## 5. Screens

New menu **Wholesalers**:

1. **List:** each wholesaler with gold grams, silver grams, rupees owed, oldest open bill. Filters: owes grams, owes money, advance paid.
2. **Wholesaler page:** two big balances, buttons **Receive goods · Cut rate · Pay · Return**, tabs for Statement, Bills, Items, Memo stock, Touch rates.
3. **Receive goods** (steps): wholesaler and bill number → items (scan or type, weight, purity, touch) → making charges → rate open or fixed → review grams and rupees → save and print tags. This creates the stock. You never enter it twice.
4. **Cut rate:** grams (quick buttons 25%, 50%, all) and rate → preview new balances and gain or loss → PIN → save.
5. **Pay:** choose Cash / Bank / UPI / Gold / Silver. For metal: gross, tested purity, fine grams shown live. One payment can have several lines (part cash, part gold).
6. **Statement and slip:** printable, built in Part 3's receipt engine.

All forms keep drafts, work at phone width, and show the balance before and after.

---

## 6. Situations covered

The full list of scenarios, the sold-but-unpaid case, the algorithms and the wiring are in `2026-12-29-part1b-wholesaler-scenarios-and-wiring.md`.

- **Part cut many times:** each cut is its own line with its own rate and date.
- **Which bill a cut belongs to:** oldest first by default; you can pick another.
- **Item sold before the rate is cut:** fine. Item cost stays; the difference goes to rate gain or loss.
- **Item returned after its grams were already cut:** its value comes off the rupee balance at a rate you type.
- **Wholesaler's touch differs on one bill:** touch is per line, prefilled from his touch schedule.
- **Test at the wholesaler gives a different purity:** you enter the agreed purity; both tested and agreed are kept.
- **Making charge taken in grams instead of money:** add it to the touch, or enter it as extra fine grams.
- **Overpayment or advance:** balance goes negative and is used against the next bill.
- **Two phones saving at once:** the second is refused and asked to retry. A double tap cannot post twice.
- **Back-dated entry:** allowed, marked "entered later", and balances recompute in date order.
- **GST bill from a wholesaler:** off by default. When on, GST is added to rupees only, never to grams. If the rate changes later, enter his debit or credit note as an adjustment. Please have your CA confirm this treatment.
- **Memo (approval) goods:** nothing is owed until you keep or sell. Then the same "Receive goods" entry is made automatically.
- **Karigar metal:** the same method can serve karigar accounts later. Not in this part.

---

## 7. Billing only from stock

1. Remove both "Custom item" buttons.
2. **The server refuses any gold or silver line that is not a stock item.** This is the real protection.
3. Scanning a tag adds the item at once. Search shows only sellable stock, with pieces and weight left.
4. Metal and purity come from stock and cannot be edited.
5. The rate follows the item's purity. Where no rate is saved for a purity, it is worked out from the 24K gold or 999 silver rate, and shown so you can change it.
6. Making charge comes from the item. Wastage and hallmark defaults come from Settings.
7. Single item: if the weighed value differs by more than 20 mg, the app asks you to re-weigh or give a reason.
8. Lot: cannot exceed the pieces or grams left.
9. Item on the counter but not in the app: **"Add to stock"** from the billing screen (with its source), then it joins the bill.
10. Saved estimates are checked against stock again before becoming a bill.
11. Repair or polish charges: a separate service line with no metal (your answer needed).

---

## 8. Metal position (NOP)

**Question it answers:** "If gold moves ₹100 per gram, do I gain or lose, and how much?"

```
  Metal you have        (shop stock, on tray, on approval, old metal, with karigar or refiner)
− Metal you must give   (rate-open grams to wholesalers, customer metal deposits,
                         orders whose price is already fixed)
= Net position          plus: you gain when the rate rises
                        minus: you lose when the rate rises
```

Girvi gold and memo goods are **not yours**. They are shown in a separate box and never counted.

Screen design:
- Gold and silver cards: net grams, value today, effect of ±₹100/g, in plain words
- A step chart from "you have" down to "net"
- Table of wholesalers with grams owed and age, with a **Cut rate** button on each row
- Line chart of net position over time (one snapshot at each day close)
- Tap any number to see the items or bills behind it
- The daily tray weighing stays, in its own tab
- If today's rate is missing, it says so and asks for it. No made-up rate

---

## 9. Menus

| Menu now | Proposed |
|---|---|
| "Wholesalers & Vendors" and "Predefined Partners" are the same page, listed twice | Listed once |
| Wholesaler work is spread over Vendor Girvi, Stock & Metal and the Rate Cut Queue | New **Wholesalers** menu: Balances · Receive goods · Cut rate · Pay · Memo stock · Touch rates |
| Stock & Metal holds eight mixed items | **Stock:** Stock list · Add stock · Tags & barcode · Hallmarking · Jangad to customers · Stock check · **Metal position** |
| Rate Cut Queue | Replaced by Wholesalers → Cut rate |
| Vendor Girvi | Loans & queue · Lockers |
| Accounts holds "Pure Metal & Backup" | Pure metal moves to Metal position; backup stays in Settings |

Old links keep working and forward to the new place. The phone bottom bar stays as it is.

---

## 10. Data and safety

- **New tables:** wholesaler bill and its lines, and one append-only **wholesaler ledger** (date, type, metal, grams change, rupees change, rate, bill, payment, journal, reason).
- Each stock item records the bill it came from and its cost.
- Balances are always added up from the ledger, never typed into a stored total.
- One wholesaler list: the existing Partners.
- **Starting figures:** for each wholesaler you enter grams and rupees owed on a chosen date.
- Old free-text vendor names are offered for matching to a wholesaler. Nothing is guessed.
- The database is backed up before the change, and the change only adds tables and columns.

---

## 11. Build order

Each stage is finished, tested and can go live on its own.

| Stage | Contents | Test |
|---|---|---|
| A | Billing from stock only, correct rate and making charge (problems 7 to 10) | Server refuses a non-stock metal line; rate matches purity |
| B | Wholesaler ledger, accounts, cost of goods | The month in section 4 ends at zero and the books tie; reversal restores |
| C | Wholesaler screens, receive goods, cut rate, pay, statement | Full journey on phone and computer widths |
| D | Starting balances, memo keep and sell | Balances match your paper figures |
| E | Metal position | Each number matches its list |
| F | Menus, remove the old rate screens | Every old link forwards correctly |

Stage A is small and fixes wrong bills, so it should go first.

### Document changes needed (your rules say documents first)

- **FR-PUR-04 and FR-PUR-05** now say a rate cut also changes item cost. Proposed wording: "A rate cut records the grams, rate and PIN, moves the value from metal payable to money payable, and records the difference as rate gain or loss. Item cost does not change."
- **New FR-PUR-08:** payments to a wholesaler in cash, bank, UPI, gold or silver, in part or full.
- **New FR-PUR-09:** append-only wholesaler ledger with separate gram and rupee balances.
- **New FR-POS rule:** metal lines on a bill must come from stock.
- Matching updates to the schema and API sections of 03_TECH and the screens in 02_DESIGN.

---

## 12. Your answers needed

1. **Item cost after a rate cut:** keep it as at receipt and show the difference as gain or loss (recommended), or re-cost unsold items as the documents say now?
2. **How does your main wholesaler count grams:** weight × touch (assumed), or purity plus a separate wastage %?
3. **Making charges:** paid in rupees (assumed), in grams, or both?
4. **A rate cut applies to the oldest bill first** (recommended), or will you always choose?
5. **Repair or polish charges** on a bill without a stock item: allow (recommended) or not?

---

## Part 2: Customer 360 (to be planned next)

Your requirements:
- Every transaction of a customer in one place: sales, udhari, girvi, vendor girvi of their items, old gold, orders, jangad, payments
- Tap any figure to open that bill, girvi or voucher
- Modern tabs, clear presentation, charts and graphs
- A better customer list

A customer page with a combined ledger already exists. Part 2 rebuilds it around these points.

## Part 3: Bills, receipts, Khata 360 (planned after Part 2)

Your requirements:
- Redesign every bill and receipt, with the right data everywhere
- Girvi and vendor girvi papers hide firm names
- Fix export everywhere there is a bill or receipt
- A non-GST bill, which is most of them, shows no GST columns at all
- Fix the Khata 360 calculation breakdown link, and check every calculation for improvement

Found so far (from the code, not yet reproduced on screen):
- The app has **no print layout**. "Print" prints the whole screen, and bills have no PDF download.
- The bill table always shows the HSN column, even without GST.
- In Khata 360, **"Run Calculation & View Breakdown" does not open the breakdown tab**, and the previous customer's figures are not cleared when another is opened. These are small and can be fixed early if you wish.

---

## Research note

I found no reliable public description of how jewellery software handles bhav katna, so the method above is built from your description, your project documents and ordinary double-entry rules. Please let your CA check section 4.

Related reading:
[Business Central: vendor metal ledger paid in gold](https://businesscomputing.freshdesk.com/support/solutions/articles/67000725620-metal-ledger-entries) ·
[GST Council FAQ on gems and jewellery (provisional price)](https://gstcouncil.gov.in/sites/default/files/2024-02/sectoral-fq-gems-jewellery.pdf) ·
[World Gold Council: accounting for gold](https://www.gold.org/download/file/8249/guidance-on-accounting-for-gold-feb-2018.pdf)
