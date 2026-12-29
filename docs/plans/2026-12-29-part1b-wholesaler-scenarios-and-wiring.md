# Part 1B: Every scenario, the algorithms and the wiring

Date: 29 Dec 2026. Companion to `2026-12-29-part1-wholesaler-metal-billing-plan.md`. **Plan only, no app code changed.**

---

## 1. The main case: stock is sold, the wholesaler is not yet paid

**The rule:** selling an item does **not** change what you owe the wholesaler. The sale and the wholesaler account are two separate things. You still owe the same grams; you have only turned the metal into money.

**Why it matters:** until you cut or give metal, you carry the rate risk on an item that is already gone.

Example (made-up round rates). A 10 g item, his touch 92%, so **9.2 g owed**. Received when the rate was ₹10,000, making ₹3,000, so cost ₹95,000. You sell it for ₹1,03,000 before GST.

| You cut the 9.2 g | Rate then | Profit on the sale | Rate gain or loss | **Final profit** |
|---|---|---|---|---|
| Soon after the sale | ₹10,200 | 8,000 | − 1,840 | **6,160** |
| Later, rate went up | ₹11,000 | 8,000 | − 9,200 | **−1,200 (loss)** |
| Later, rate went down | ₹9,500 | 8,000 | + 4,600 | **12,600** |

### What the app will do

1. **At sale:** posts the item's cost against the sale. The grams stay open.
2. **Sold, not yet covered:** a list per wholesaler showing item, sale date, grams still open, money received, and value of those grams at today's rate.
3. **After saving the bill** (owner and manager only), three buttons:
   - **Record a rate cut** (only if you have agreed it with him)
   - **Give metal** (for example the old gold taken on this same bill)
   - **Keep open** (adds it to the list)
4. **At day close:** "Today you sold 23.4 g of metal not yet paid for."
5. **On the wholesaler page:** a **Cover sold items** button that fills in exactly those grams.
6. **On each item:** its history: received → sold → covered, with the final profit once covered.

The app never cuts a rate by itself. A cut is an agreement between you and him; the app records it.

**Old gold helps:** metal taken from a customer offsets metal you owe. The metal position screen shows the net.

---

## 2. All scenarios

"Grams" and "Rupees" mean what you owe the wholesaler.

### A. Selling

| # | Scenario | What happens | What the app does |
|---|---|---|---|
| A1 | Sold, not cut, not paid | No change to grams or rupees | Section 1 |
| A2 | Sold on udhari and wholesaler unpaid | No change | List shows "customer owes you, you owe him" |
| A3 | Part of a lot sold (some pieces or grams) | No change | Cost and grams shared by weight; the last piece takes the remainder |
| A4 | Sold weight differs slightly from received | No change | Within 20 mg accepted; more needs re-weigh and reason, recorded as stock loss |
| A5 | Bill cancelled | No change | Item returns, its cost is reversed |
| A6 | Customer returns it after you already cut | No change | Item is stock again at its old cost; your payment to him stands |
| A7 | Exchange for another item | No change | Return of one plus sale of the other |
| A8 | Defective: customer returns, you send it to him | Goes down (see C4) | Return and wholesaler return in one flow |
| A9 | Jangad: out with a customer | No change | Shows as on approval; still counted as unpaid stock |
| A10 | Jangad kept by customer | No change | Becomes a sale |
| A11 | Custom order made by the wholesaler | Grams go up on receipt | Bill line linked to the order; if the customer's price is fixed, shows "cut now to protect your margin" |

### B. Stock changes without a sale

| # | Scenario | What happens | What the app does |
|---|---|---|---|
| B1 | Unsold for long | No change | Ageing list with his return-window days |
| B2 | Stolen or lost | **You still owe him** | Stock written off as loss, reason required, insurance note |
| B3 | Melted into old metal | No change | Jewellery stock moves to old metal at cost |
| B4 | Sent to karigar; weight changes | No change | New weight recorded as a correction; loss shown |
| B5 | Pledged to a financier while unpaid | No change | Allowed, with a warning "not yet paid for" |
| B6 | Tested purity is lower than billed | Goes down if he agrees | Adjustment entry with his note; item purity corrected |
| B7 | Hallmarking rejected | As C4 if returned | Return flow |
| B8 | Item deleted by mistake | Not allowed | Refused if it has a bill or sale; use return, loss or correction |
| B9 | Weight or purity edited | Not allowed directly | **Correct item** action with reason; balance adjusted if he agrees |

### C. Wholesaler account

| # | Scenario | What happens | What the app does |
|---|---|---|---|
| C1 | Cut part of the grams, several times | Grams down, rupees up each time | Each cut kept with its own rate and date |
| C2 | Cut more than you owe (booking ahead) | Grams go negative, rupees up | Shown as advance; next goods use it at that rate |
| C3 | Gold given before goods arrive | Grams go negative | Same as above |
| C4 | Goods returned, grams still open | Grams and his making charge down | Item leaves stock |
| C5 | Goods returned after grams were cut | Rupees down at the return rate you agree | Difference shown as gain or loss |
| C6 | Cash paid without saying which grams | Rupees down, may go negative | Held as advance money |
| C7 | Cash for grams at today's rate | Grams down | Cut and payment saved together |
| C8 | Part cash, part gold, part silver | Each line lowers its balance | One voucher, several lines |
| C9 | Silver given against a gold account | Rupees down by its value | Optional cut of gold in the same voucher |
| C10 | Cheque or transfer bounces | Rupees back up | Reverse the payment |
| C11 | Cut agreed on phone, entered later | As of the agreed date | Back-dated, marked "entered later" |
| C12 | Wrong rate or weight entered | Reversed and re-entered | Refused if later entries used it; they are listed so you reverse them first |
| C13 | His statement differs from yours | None until agreed | Enter his figure, see the difference, match line by line, post an adjustment |
| C14 | He gives a discount or rounds off | Rupees or grams down | Adjustment with reason |
| C15 | He charges interest or delay charges | Rupees up | Charge entry, an expense |
| C16 | Due date passes | No change | Reminder and ageing |
| C17 | Same bill number entered twice | Nothing | Warning before save |
| C18 | You sell him old gold or metal | Rupees or grams down | Same as giving metal |
| C19 | You stop dealing with him | Both to zero | Final cut and settlement; wholesaler closed, history kept |

### D. Where stock comes from

| # | Source | Owed to anyone? |
|---|---|---|
| D1 | Wholesaler bill, rate open | Grams, plus making in rupees |
| D2 | Wholesaler bill, rate fixed | Rupees |
| D3 | Wholesaler bill, paid on the spot | Nothing |
| D4 | Memo (approval) goods | Nothing until kept or sold, then D1 or D2 |
| D5 | Memo goods lost | Rupees at the agreed rate |
| D6 | Old stock you already had (opening) | Only what you enter as his starting balance |
| D7 | Old gold bought from a customer | Nothing to a wholesaler |
| D8 | Made by karigar from your metal | Karigar account, not wholesaler |

### E. Operations

| # | Scenario | Protection |
|---|---|---|
| E1 | Save button tapped twice | Posted once |
| E2 | Two devices paying the same wholesaler | Entries for one wholesaler are processed one at a time |
| E3 | Internet drops halfway | Everything saves or nothing does |
| E4 | No rate saved for today | Asks for it; never invents one |
| E5 | Cash drawer would go negative | Warns, still allows (your no-limit rule) |
| E6 | Staff tries to cut a rate or pay | Owner only, with PIN |
| E7 | GST bill from a wholesaler | GST goes to rupees only, never grams |
| E8 | Year end | Balances carry over; nothing to close |
| E9 | Restore from backup | New tables are included automatically |

---

## 3. Ten rules that must always be true

1. A wholesaler's balances are the sum of his entries. No total is typed or edited.
2. Entries are never changed or deleted, only reversed.
3. Every entry that moves value has a balanced accounts journal in the same save.
4. Metal payable in the books equals the value carried on all open grams, to the paisa.
5. Money payable in the books for wholesalers equals the sum of their rupee balances.
6. Gold and silver stock accounts equal the cost of items on hand (once every item has a cost).
7. Selling, moving or losing an item never changes grams by itself.
8. A wholesaler cannot have open owed grams and open advance grams of the same metal at once.
9. Every metal line on a bill comes from a stock item and records its cost.
10. Reversing an entry gives back exactly what it took, to the milligram and paisa.

A **Health check** screen tests rules 1 to 9 and lists anything that does not match.

---

## 4. Algorithms

Weights are whole milligrams. Money is whole paise. Rounding is half-up, once.

**Owed grams** = net weight × his touch.

**Lot:** each time grams become owed (or are given in advance) a lot is created with `open grams` and `value carried`.

```
take(lot, x):
    value = lot.value                     if x == lot.open      # last take gets the remainder
          = round(lot.value × x / lot.open) otherwise
    reduce lot.open by x and lot.value by value
```

**Receive goods**
```
for each line:
    first use advance lots (item cost = the rate already locked)
    the rest becomes a new owed lot at today's rate
    item cost = metal value + its making charge
    Dr stock; Cr metal payable; Cr money payable (making, GST)
rate fixed on the spot = receive, then cut at once
```

**Settle grams** (used by rate cut and by giving metal)
```
input: x grams, total = what was given for them
       (cut: x × rate, goes to money payable)
       (metal: cost of the metal given, leaves stock)
use owed lots, oldest first (or the bill / sold items you pick)
grams left over become an advance lot
Dr metal payable (value carried)
difference → rate gain or rate loss
Cr money payable (cut)  or  metal stock (metal)
```

**Pay money:** Dr money payable, Cr cash or bank. A running balance, no matching needed.

**Return goods:** grams still open on that line leave the line's lot; grams already settled become a rupee credit at the agreed return rate; stock leaves at item cost; the difference is gain or loss.

**Reverse:** allowed only if no later entry used what this one created. Writes opposite allocations, opposite journal, opposite cash row.

**Cost at sale:** the item's cost (for a lot, the share by weight, last piece taking the remainder) is stored on the bill line, so a return restores exactly that.

**Sold, not covered** (per bill line)
```
sold owed   = line owed × (weight sold ÷ weight received)
covered     = line owed − grams still open on the line
not covered = max(0, sold owed − covered)
```

---

## 5. Data and wiring

### 5.1 New data

| Table | Holds |
|---|---|
| Wholesaler bill | number, his bill number, date, making, GST, rate open or fixed, photo |
| Bill line | item, weights, purity, touch, owed grams, rate that day, cost |
| Wholesaler entry | date, type, metal, grams change, rupees change, rate, bill, payment, reason, reversal link |
| Metal lot | owed or advance, grams and value at creation |
| Lot use | which entry took how many grams and what value from which lot |

Additions: item source and bill line; cost on each bill line of a sale; `SUPPLIER` payment reference type; accounts 2101 and 4008. Wholesalers are the existing partner records.

### 5.2 One service does all of it

- `domain/wholesaler/`: the calculations above, no database, fully tested
- `server/services/wholesaler.ts`: the only code allowed to write wholesaler entries

Every save runs in this order, in **one** transaction:

```
check role and PIN → refuse a repeat → lock this wholesaler →
read open lots → calculate → write entry, lot use, payment and cash row,
accounts journal, stock movement, audit log → commit
```

### 5.3 New server routes (`/api/v1/wholesalers`)

| Route | Does | Who |
|---|---|---|
| `GET /` , `GET /:id/statement` | balances, statement | Manager, Owner |
| `POST /:id/bills` | receive goods | Manager, Owner |
| `POST /:id/cuts` | rate cut | Owner + PIN |
| `POST /:id/payments` | cash, bank, metal | Owner |
| `POST /:id/returns` | send goods back | Manager, Owner |
| `POST /:id/adjustments` | discount, charge, correction, opening | Owner + PIN |
| `POST /entries/:id/reverse` | reverse with reason | Owner + PIN |
| `GET /sold-uncovered` | section 1 list | Manager, Owner |

### 5.4 Changes to existing parts

| Existing | Change |
|---|---|
| Add stock, bulk add | Ask the source; a wholesaler source goes through the bill service |
| Edit item | Weight, purity, metal, cost and status locked for billed or sold items |
| Delete and bulk delete item | Refused if it has a bill or a sale |
| Billing (POS) | Stock-only lines; post cost of goods; show the cover buttons |
| Cancel, return, exchange | Reverse cost of goods |
| Jangad settle and loss | Sale posts cost; loss posts write-off |
| Memo keep, sell, loss | Use the wholesaler service |
| Cashbook "vendor payment" | Ask which wholesaler and go through the service |
| Day close | Save position snapshot; show sold-uncovered grams |
| Vendor girvi packet | Warn if an item is not yet paid for |
| Rate cut queue, purchase lots, Jangad "Bhao Katna" | Retired after records are moved |
| Old second sale route (`/api/v1/sales`) | Removed (needs your yes) |
| Coverage test | Fails if anything else writes wholesaler entries, or sells without posting cost |

### 5.5 Found while checking these paths

- Any item can be deleted, or have its weight, purity or status changed, even after it was sold.
- Sales record no cost of goods.

---

## 6. How it will be proven

- Every row in section 2 that changes a balance becomes an automatic database test.
- The calculation was tried with a small throwaway script (not app code): the month example ends at zero with a 4,600 gain; the three profits in section 1 come out as shown; an advance case ties; and 120,000 random receive, cut, metal and money entries kept grams and both payables matching.
- The script did **not** cover returns, reversals, lot items or the stock accounts. Those are proven by the app tests in stage B.

---

## 7. More answers needed (with the five in Part 1)

6. **Sold goods:** show the cover buttons after each bill (recommended), or only the list and the day-close line?
7. **Stock you have now but have not paid for:** enter only total grams and rupees per wholesaler (quicker, recommended), or also mark which items they are? Without marking, the sold-uncovered list starts from new bills only.
8. **Old second sale route:** may I remove it?
