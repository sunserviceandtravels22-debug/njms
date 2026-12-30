# Part 10c: Customer 360, can we lend this customer more?

Date: 30 Dec 2026. Part of Part 10. **Plan only, no app code changed.**

Screen: `mockups/2026-12-30-part10c.html` (made-up figures).

**This replaces Part 10 section 2 where they differ:** udhari is now **counted inside** the combined meter, as you asked.

Contents: 1 today · 2 the sum · 3 the answer on screen · 4 what counts · 5 every case · 6 how it connects · 7 data, stages, choices.

---

## 1. Today

- The customer page adds girvi principal, girvi interest and udhari, less advance. **It never looks at what the metal is worth**, so it cannot say whether you can lend more.
- The advance it subtracts includes advance taken for orders, which is already promised to that order.
- A calculation meant to show a customer's total returns zero and is unused.

**On a copy of your backup of 30 Dec** (rate of 29 Dec, 65% limit): 4 customers have open dues, 3 of them with girvi. Counting girvi and udhari together, **1 has room, 2 are over the limit, and for 1 of those the dues are more than the metal is worth**. Please check that customer's ticket and weights first.

---

## 2. The sum

```
Value      = metal you hold for them (net weight × purity × today's girvi rate)
Owed       = girvi principal + girvi interest to today
           + udhari principal + udhari interest to today
           − money of theirs you hold that is free
Cover      = Owed ÷ Value                (the meter)
Ceiling    = your limit × Value
Room       = Ceiling − Owed              (what more you can lend today)
```

Gold and silver can have their own limits: Ceiling = gold limit × gold value + silver limit × silver value.

### 2.1 Worked example

| | Value | Owed | Own cover |
|---|---|---|---|
| Girvi A (₹35,000 + ₹5,000 interest) | ₹1,00,000 | ₹40,000 | 40% |
| Girvi B (₹15,000 + ₹3,000 interest) | ₹20,000 | ₹18,000 | 90% |
| Udhari, 12 days late | — | ₹5,000 | no metal |
| **Together** | **₹1,20,000** | **₹63,000** | **52.5%** |

Limit 65% → ceiling ₹78,000 → **room ₹15,000**. Without the udhari it would have looked like ₹20,000.

### 2.2 How much to suggest

Room today is the most. Interest keeps running, so the app offers three amounts:

| Suggestion | Stays inside the limit for | Here |
|---|---|---|
| Most | today only | ₹15,000 |
| Usual | 3 months, if nothing is paid | ₹11,500 |
| Careful | 6 months | ₹8,400 |

Calculation: `amount ≤ (Ceiling − Owed after n months) ÷ (1 + new rate × n)`. Here girvi interest runs ₹925 a month and the new money is at 2%.

### 2.3 The other questions it answers

| Question | Answer in the example |
|---|---|
| **They want ₹30,000. What must they bring?** | Extra value ₹23,077 → about **3.6 g of 22K** at ₹7,000 (today, with no room for later interest) |
| They bring a 10 g 22K piece | Value ₹1,84,120 → room **₹56,678** |
| Clear the udhari out of the new money | New loan ₹20,000 = ₹5,000 clears udhari + **₹15,000 in hand** |
| They pay ₹10,000 now | Goes to late udhari, then interest → owed ₹53,000, room **₹25,000** |
| Gold falls 10% | Room **₹7,200** |
| They want ticket A's ornaments back | Must first pay **₹50,000** so the rest still covers what stays |
| Nothing is paid for 6 months | Owed ₹68,550, room ₹9,450 |

---

## 3. The answer on the screen

At the top of Customer 360, before any tab:

```
  CAN LEND UP TO  ₹15,000                         Watch
  [███████████░░░░|░░░░░░]  52.5% of ₹1,20,000   limit 65%
  Usual ₹11,500 · Careful ₹8,400
  Because: udhari ₹5,000 is 12 days late · ticket B is at 90% on its own
  [Lend more]  [Collect]  [What if…]
```

The first line is one of four plain answers:

| Answer | When |
|---|---|
| **Yes, up to ₹X** | Room, and nothing against them |
| **Yes, after…** | Room, but something to settle first (late udhari, a past-due ticket, missing ID) |
| **Only against new ornaments** | No room, but new metal would work: shows the grams |
| **No: over by ₹Y** | Above the limit: shows what they must pay |

It never blocks. The owner can lend above room with a reason and PIN, and that is recorded.

Below, two lists side by side, so every rupee can be traced:

- **What they owe**: each ticket (principal, interest), each udhari (and its bill), auction shortfall.
- **What you hold**: each ornament with weight, purity, value and place; advance; surplus to return.

Then **What if**: fields for new ornaments, amount wanted, a payment, rate up or down, months ahead. Every figure moves as you type; nothing is saved.

---

## 4. What counts

| Item | Counted? | Why |
|---|---|---|
| Girvi principal and interest | Yes | Secured |
| Udhari, on time or late | **Yes** | You asked: it is money they owe you |
| Unpaid part of a bill | Yes (it is udhari) | |
| Udhari they dispute | Yes, marked; a switch leaves it out | |
| Written-off udhari | No, but shown, and it lowers standing | Already given up |
| Cheque not yet cleared | Still owed until it clears | |
| Auction shortfall | Yes | |
| Free advance with you | Subtracted | Their money |
| Advance promised to an order | **Not subtracted** | Spoken for |
| Surplus you owe them | Subtracted | |
| Order not yet delivered | Not owed yet; shown beside | |
| Goods with them on approval (jangad) | Shown beside; a switch counts it | Yours until billed |
| Ornaments with a vendor | Counted in value, **marked "with vendor"** | You owe them back but cannot hand over now |
| Their metal you keep (metal account) | Not counted unless they agree in writing | |
| Old gold you bought from them | Not counted | Yours already |

### 4.1 What you may hold back

Counting udhari in the meter tells **you** whether to lend. It does not by itself let you keep ornaments for udhari. For that the signed agreement must say so:

> "मेरे किसी भी पर्चे के गहने, मेरी पूरी बकाया रकम (उधारी सहित) चुकने तक रखे जा सकते हैं।"
> Ornaments on any of my tickets may be held until everything I owe, udhari included, is paid.

With it: release checks the combined figure. Without it: each ticket releases on its own dues, and the screen says "udhari ₹5,000 is not secured".

---

## 5. Every case

### 5.1 Who and what they have

| # | Case | What happens |
|---|---|---|
| L1 | One ticket, no udhari | Same sum with one line |
| L2 | Many tickets | Combined; each shows its own bar |
| L3 | Girvi and udhari | As section 2 |
| L4 | Udhari only, no metal | No meter: "Nothing held. Unsecured ₹X". Lending more is shown as unsecured |
| L5 | Metal but nothing owed (paid, not collected) | Waiting to be handed back; not counted as security for new money unless re-pledged |
| L6 | No open dues at all | "New ticket" with the grams needed for an amount |
| L7 | Gold and silver | Own rates and limits |
| L8 | Same person entered twice | Warns and offers merge before answering |
| L9 | Family members | Never combined; may be listed as related |
| L10 | Guarantor for someone else | Shown: "guarantees ₹X for …"; not added |

### 5.2 Time and price

| # | Case | What happens |
|---|---|---|
| L11 | Rate not set today | Uses last rate, says its date, "set today's rate" |
| L12 | Rate jumps or falls | Every answer changes at once; alert for those now over |
| L13 | Ticket past its date | "Renew or settle first" |
| L14 | Interest about to compound | Shows the date and the jump |
| L15 | Very old ticket, small value | Flagged "under water" |

### 5.3 Money moving

| # | Case | What happens |
|---|---|---|
| L16 | Lends more on an existing ticket | Top-up at today's rate; meter before and after |
| L17 | New ticket with new ornaments | Room includes them |
| L18 | New money without ornaments | Against combined room, needs the agreement |
| L19 | Sets off udhari from new money | Two lines, one receipt |
| L20 | Part payment | App suggests where it helps most (late, then highest interest); you can change it |
| L21 | Pays everything | Room = full ceiling; ornaments offered back |
| L22 | Overpays | Kept as advance |
| L23 | Cheque bounces | Room drops again; marked |
| L24 | Wrong entry reversed | Figure follows |
| L25 | Buys new jewellery on udhari | Billing shows "room ₹15,000 → ₹… after this bill" |
| L26 | Sells pledged ornaments to you | Part 10b section 6; value and dues both leave |

### 5.4 Ornaments moving

| # | Case | What happens |
|---|---|---|
| L27 | Wants one ornament back | Smallest payment to keep the rest inside the limit |
| L28 | Swaps one ornament for another | Value difference shown before agreeing |
| L29 | Ornaments with a vendor | Counted and marked; release needs recall |
| L30 | Re-weighed, weight differs | Correct with reason; figure follows |
| L31 | Ornament lost or damaged with you | Removed from value; your liability shown |

### 5.5 Trust and permission

| # | Case | What happens |
|---|---|---|
| L32 | Blocked or "Stop" standing | Answer shows it first; owner PIN to continue |
| L33 | Good long-standing customer | Owner may give them a higher limit, with reason |
| L34 | No ID on file | "After ID" |
| L35 | Staff login | Sees owed and the answer; value and limit only if you allow |
| L36 | Customer asks for their statement | Dues and ornaments with weights. **Never value, cover or room** |
| L37 | Dispute about what was told | The figure shown when lending is saved with the loan |

---

## 6. How it connects

**One calculation** (`customer position`) is used by every screen, so they cannot disagree. It takes the customer and, optionally, "what if": new ornaments, new amount, payment, release, rate, months.

| Module | What it shows or does |
|---|---|
| Customer 360 | The answer, both lists, what if |
| Girvi list | One row per customer with cover and room; sort and filter by room or over limit |
| Girvi ticket | "This customer together: 52.5%, room ₹15,000" |
| New girvi form | Room as soon as the customer is picked; updates as ornaments are added |
| Udhari new, and billing on udhari | Room before and after; warning when the sale takes them over |
| Search and customer picker | Owed and room beside the name |
| Collect money | Where it goes, and the new room |
| Release and buy-back | Whether the rest still covers |
| Vendor girvi | Before sending a packet: this customer's figure and agreement |
| Orders | Advance shown as promised, not counted |
| Alerts | "Over limit" per customer, once, not per ticket |
| Dashboard | Room you could still lend; customers over; unsecured udhari |
| Reports | Exposure report: by customer, secured and unsecured |
| Activity log | Figure saved at each lending, and who approved above room |
| Papers | Customer copy: dues only. Your copy: cover and room |

**What changes the figure**: girvi given, paid, topped up, released; udhari given, paid, reversed, written off; cheque result; advance in or out; rate change; ornament added, removed or re-weighed; vendor send or return; merge of customers.

**Large numbers**: for lists, the figure is kept per customer, refreshed on each of those events and each rate change, and stamped "as of". Opening a customer always calculates live.

---

## 7. Data, stages, choices

**Data (additions):** customer's agreement and date; optional own limit with reason; figure saved on each lending; per-customer kept figure for lists.

**Stage.** This is stage **10B** of Part 10, made fuller: the calculation, the answer card, what if, and its use in billing, udhari and girvi. Done when the example above and L1 to L37 are tests, and every screen in section 6 shows the same figure.

**Decided by you:** udhari is counted in the meter.

**Choices** (recommended first), numbered after Part 10b's:

21. Suggested amount: **usual (3 months)** / most / careful.
22. Disputed udhari: **counted, marked** / left out.
23. Goods on approval: **shown beside** / counted.
24. Own higher limit for a trusted customer: **owner only, with reason** / not allowed.
25. Staff see value and room: **no, only the answer** / yes.
26. Agreement to hold ornaments for udhari too: **ask when a customer has both** / always / never.
