# Part 10b: bills, receipts and counter steps

Date: 30 Dec 2026. Part of Part 10. **Plan only, no app code changed.** "Read" means seen in the code; "Tried" means run on a throwaway copy with made-up records.

Sample papers: `mockups/2026-12-30-part10b.html` (made-up figures).

Contents: 1 what is wrong today · 2 how papers will work · 3 what each side may see · 4 every paper · 5 counter steps for every case · 6 customer sells the pledged ornaments to you · 7 language and wording · 8 data, stages and choices.

---

## 1. What is wrong today (all read from the code)

| # | Paper | Problem |
|---|---|---|
| D1 | Girvi ticket | The **customer copy prints the value of every ornament** |
| D2 | Girvi ticket | The "safe packet copy" is the same as the customer's: no locker, seal or value for you |
| D3 | Girvi ticket | Prints `COMPOUND_YEARLY`, the loan status, a reprint count and the full ID number |
| D4 | Girvi money | No receipt for interest, part payment, waiver, part release or auction. Nothing offered after a new loan. The release receipt shows no money: no interest paid, discount or total |
| D5 | Udhari | The udhari screen prints nothing. The customer page prints a receipt with no number and no balance. No signed udhari paper |
| D6 | Vendor girvi | Only a packet slip. Nothing for money paid, packet returned or swapped |
| D7 | Memo stock, wholesalers | No goods-received note, return challan, payment voucher or metal-cut slip; only a statement |
| D8 | Old gold or silver bought | Shows the code `CASH_PAYOUT` and the full PAN or Aadhaar; no rate per gram or deductions; cannot be printed again after closing |
| D9 | Sales bill | Counter and history print different layouts. The small bill says "BIS Hallmark Guaranteed · No Cash Refund" on every sale, hallmarked or not. No return, exchange or cancel note. Estimates cannot be printed |
| D10 | Orders | Booking slip only: no receipt for later advances, no cancellation paper, no karigar metal slip |
| D11 | Cash | The voucher number is the tail of an internal code |
| D12 | Jangad | "48 Hours Max" is fixed text, whatever the return date |

---

## 2. How papers will work

1. **Every movement of money or goods makes a numbered paper**, saved whether or not you print it.
2. **Saved as printed.** A later reprint is the same, marked `DUPLICATE`. A change makes a new paper that names the old one. Nothing is deleted; a wrong one is marked `CANCELLED`.
3. **Two copies, two designs.** The customer copy, and the shop copy with an extra box headed **OFFICE ONLY**.
4. **A field is either for the customer, for the shop, or never printed.** The customer design cannot contain a shop field, and a test checks it.
5. **Print again from anywhere**: the record, the customer page, search, or a Papers list with date, type and number.
6. **Sizes**: A4, A5, 80 mm roll. **Send**: WhatsApp text now; a picture or PDF needs one added library, which I will ask about first.
7. After saving, the screen shows: Print · WhatsApp · Done. It never closes silently.

---

## 3. What each side may see

| Paper | Customer sees | Only your copy adds | Never on paper |
|---|---|---|---|
| **Girvi ticket** | Ticket no, date, name, relation, address, ID (last 4), ornaments with gross, stone and net weight, visible condition, amount in figures and words, rate, method, due date, terms, signatures | **Value of each ornament, rate used, purity tested, leverage, limit**, locker or tray, seal, combined cover, staff, approvals, private notes | Margin, vendor names, other customers |
| **Girvi receipt** | Paid, split into interest and principal, discount, balance today, ornaments given back and kept | Value left, leverage after, drawer or bank, staff | |
| **Sales bill** | Item, HUID, purity, weights, rate, making, stone charge, discount, GST, old gold adjusted, paid, balance, bank details | Cost, profit, stock tag source, salesperson | Wholesaler and purchase rate |
| **Udhari receipt** | What it was for, paid now, interest, principal, balance, next date | Standing, girvi cover, collector | |
| **Old gold bought** | Weights, deductions, tested purity, rate per gram, price, how paid, declaration | Today's market rate, expected melt value, margin, hold-until date, photos | |
| **Vendor papers** (vendor sees) | Lot, packet seals, weights, amount, rate, dates | Your margin, customer's name and dues | Customer's loan amount and rate |
| **Wholesaler papers** (they see) | Goods, grams, touch, rate, balance | Your selling price, margin | |
| **Jangad, approval** | Items, weights, agreed value, return date | Cost | |

Why the girvi ticket hides value: it is a loan paper, not a valuation. Weight and condition protect both of you; the value is your working.

Settings will let you show or hide optional fields per paper. Value on the girvi ticket is **hidden unless you turn it on**.

---

## 4. Every paper

| Paper | Made when | Number | Signed by |
|---|---|---|---|
| Girvi ticket (two copies) | New loan | Girvi no | Both |
| Top-up and renewal slip | More money, new term | GT- | Both |
| Girvi receipt | Interest or part payment | GR- | Shop |
| Waiver slip | Interest given up | GW- | Owner |
| Release receipt and hand-back slip | Ornaments returned | GX- | Customer on receiving |
| Overdue notice 1, 2, final | By your follow-up steps | GN- | Shop |
| Auction statement | After sale | GA- | Shop; customer for surplus |
| **Buy-back receipt** | Customer sells pledged ornaments | GB- | Both, witness |
| Lost-ticket declaration; nominee release | When needed | GD- | Customer, witness |
| Vendor packet slip | Sent to vendor | RPL- | Both |
| Vendor payment voucher; return note; swap note | Each event | VP-, VR- | Both |
| Sales invoice or bill of supply | Sale | GST- or BOS- | Shop |
| Estimate | Quote | QT- | — |
| Return, exchange, cancel note | Each | CN- | Both |
| Repair job slip and delivery | Repair | RJ- | Both |
| Udhari acknowledgement | Udhari given | CR- | Customer |
| Udhari receipt; instalment sheet | Payment, plan | RCT- | Shop; customer |
| Settlement and write-off note | Agreed less | SN- | Both |
| Old gold or silver purchase voucher | Bought | OGV- | Seller, shop |
| Refinery challan and settlement | Sent, returned | RF- | Both |
| Memo goods received; return challan; sale advice | Memo stock | MI-, MR- | Both |
| Wholesaler goods received; metal cut; payment; return | Each | WG-, WC-, WP-, WR- | Both |
| Order booking; advance receipt; design change; delivery; cancellation | Order | ORD-, OA-, OC- | Both |
| Karigar metal issue and receipt; labour voucher | Karigar | KI-, KR-, KL- | Karigar, shop |
| Jangad challan and return | Approval goods | J- | Customer |
| Cash receipt and payment voucher | Other money | CB- | Receiver |
| Day summary | Day close | date | Closer |
| Account statement | Customer, vendor, wholesaler | ST- | Shop |

---

## 5. Counter steps for every case

Read each row as: **check → do → paper → tell → follow up**. The app walks you through these in order.

### 5.1 Girvi

| Case | Steps | Paper |
|---|---|---|
| New loan | Find customer, see dues and room → weigh and photograph in front of them → agree amount → pay → both sign → seal packet → put in locker | Ticket |
| Interest only | Open ticket → show interest to date → take money → note new paid-up date | Receipt |
| Part payment | Show split → take money → show new principal and next month's interest | Receipt |
| More money | Show room → agree → pay → sign | Top-up slip |
| Full release | Check ticket and person → show dues → take money → fetch packet → open in front of them → weigh → sign on receiving | Release + hand-back |
| Release some items | Show least to collect → take → hand over chosen → reseal the rest | Receipt + hand-back |
| Someone else collects | Authority letter and both IDs → owner approves | Release, with their name |
| Ticket lost | ID, declaration, witness → owner approves | Declaration + release |
| Customer has died | Death paper, nominee ID → owner approves | Nominee release |
| Overdue | Message → call → notice 1 → notice 2 → final notice → owner decides | Notices |
| Cannot pay, wants to sell to you | Section 6 | Buy-back receipt |
| Cannot pay, auction | Notices served → auction → principal, interest, costs → surplus to customer | Auction statement |
| Wrong ticket made | Cancel same day, money back, ornaments back | Cancel note |

### 5.2 Vendor girvi

| Case | Steps | Paper |
|---|---|---|
| Send | Check customer consent → open locker → weigh and seal → get money → vendor signs | Packet slip |
| Pay interest | Show vendor's figure and yours → pay | Voucher |
| Customer wants it back | Take their money → recall → pay vendor → vendor returns | Receipt, voucher |
| Receive back | Check seal → weigh → match → put in locker | Return note |
| Short or broken | Weigh in front of them → record claim → do not hand to customer | Claim note |
| Swap | Weigh both → settle difference | Swap note |
| Month end | Tick lots and payments against their book | Statement |

### 5.3 Udhari

| Case | Steps | Paper |
|---|---|---|
| Udhari on a bill | See dues and standing → agree date → customer signs | Bill + acknowledgement |
| Cash udhari | Same, pay out | Acknowledgement |
| Instalments | Agree plan → print schedule | Schedule |
| Part or full payment | Say which bill (or oldest) → take → show balance | Receipt |
| Cheque | Take → deposit → cleared or bounced | Receipt marked "subject to clearing"; bounce note |
| Settles for less | Owner approval, reason | Settlement note |
| Pays with old gold or advance | Value it → set off | Purchase voucher + receipt |
| Moves to girvi | Take ornaments → close udhari by transfer | Ticket + receipt |
| Disputes | Show statement → hold that entry → owner | Statement |

### 5.4 Sales

| Case | Steps | Paper |
|---|---|---|
| Cash, UPI or card sale | Scan → show price build-up → take → check pieces | Invoice |
| Part udhari | As above → 5.3 | Invoice + acknowledgement |
| With old gold | Test and value first → bill → net off | Purchase voucher + invoice |
| Approval (jangad) | Weigh out → sign → due date | Challan; return or invoice |
| Return | Check bill and piece → weigh → decide money or credit | Return note |
| Exchange | Return, then new bill, net difference | Return note + invoice |
| Cancel | Same day, reason, money back | Cancel note |
| Repair | Receive, weigh, photo → quote → deliver, weigh | Job slip, delivery slip |
| Quote only | Price with today's rate, valid till | Estimate |

### 5.5 Old gold and silver bought

| Case | Steps | Paper |
|---|---|---|
| Bought for money | ID, 18 or over, ownership → weigh → remove stones → test → rate → agree → pay → photo | Voucher |
| Against a new bill | Same → adjust on bill | Voucher + invoice |
| Against udhari | Same → receipt on udhari | Voucher + receipt |
| Doubt about ownership | Do not buy; record why | Note (shop only) |
| Holding period | Locker till the date | — |
| To refinery | Weigh out → challan → settlement → gain or loss | Challan, settlement |

### 5.6 Memo stock and wholesalers

| Case | Steps | Paper |
|---|---|---|
| Goods on memo | Count and weigh against their slip → sign → tag as not yours → return date | Received note |
| You sell a memo piece | Bill customer → their account → tell them | Invoice + sale advice |
| Return | Weigh → their signature | Return challan |
| Keep it | Convert to purchase at rate or touch | Received note (converted) |
| Damaged or missing | Record, agree amount | Note |
| Goods on bill | Weigh → check touch → rate fixed or open | Received note |
| Metal cut | Weigh metal → rate → both sign | Cut slip |
| Pay | Show balance in rupees and grams → pay | Voucher |
| Send goods back | Weigh → sign | Return challan |

### 5.7 Orders and karigar

| Case | Steps | Paper |
|---|---|---|
| Book | Photos, weight range, rate rule, advance, date | Booking |
| Extra advance | Take | Advance receipt |
| Change | Agree new price, sign | Change note |
| Metal to karigar | Weigh out, sign | Issue slip |
| From karigar | Weigh in, test, loss, labour | Receipt slip, labour voucher |
| Deliver | Weigh in front of customer → bill → balance | Invoice |
| Cancel | Kept amount, refund, metal back | Cancellation |

---

## 6. Customer cannot pay and sells the pledged ornaments to you

### 6.1 What it is

Two things in one sitting: **the loan is paid off** and **you buy the ornaments**. The price pays the dues; only the difference changes hands.

It is the customer's own choice, which makes it different from an auction:

| | Sale to you | Auction |
|---|---|---|
| Who decides | Customer asks | You, after notices |
| Price | Agreed, shown to them | What it fetches |
| Shortfall or surplus | Settled on the spot | Calculated afterwards |
| Paper | Signed buy-back receipt | Notices and statement |

Whether your state's pawn law lets a lender buy a borrower's own pledge is a question for your CA or lawyer. The app records it as a voluntary sale with signed consent.

### 6.2 Steps the app walks through

1. **Check**: the person is the owner (or nominee with papers); 18 or over; ornaments are in the shop (if with a vendor, recall first).
2. **Dues today**: principal, interest to date, any discount.
3. **Re-weigh and test in front of them.** Compare with the ticket.
4. **Agree the rate.** The customer sees weight, stone deduction, purity, rate and price, because this is a sale.
5. **Set off.** Price − dues:
   - **More**: pay them (cash, UPI, bank), or keep as advance, or clear udhari, or use towards new jewellery.
   - **Less**: collect it, or put it on udhari, or waive it with owner PIN.
6. **Consent**: signed declaration, thumb mark, photo of the ornaments with the customer, witness.
7. **Owner approves.**
8. **One save**: ticket closed as "sold to shop" (not "released"); dues received by set-off with no cash entry; purchase voucher; ornaments move to old-metal stock or, if you keep them for resale, get tags; only the difference goes through the drawer.
9. **Take back** the original ticket, stamp it, give the receipt, send it on WhatsApp.

### 6.3 What the customer receives

**One buy-back receipt** (हिन्दी and English) that also closes the loan:

```
गिरवी निपटान एवं खरीद रसीद · GB-261230-0001
Ticket GIR-2026-0041 closed · पर्चा बंद

Ornament        Gross     Stone    Net      Purity
Chain           10.000 g  0.000 g  10.000 g  91.6%
Rate agreed     ₹6,000 per g of fine metal
Price of ornaments                              ₹54,960

Principal                          ₹40,000
Interest to 30/12/2026             ₹ 4,800
Loan paid off from the price                    ₹44,800
Paid to you in cash                             ₹10,160
(दस हज़ार एक सौ साठ रुपये मात्र)

Declaration: मैं अपनी इच्छा से ये गहने बेच रहा/रही हूँ। ये मेरे हैं और
इन पर किसी और का दावा नहीं है। इस गिरवी का कोई हिसाब बाकी नहीं है।

Seller (signature, thumb)        Witness        For the shop
```

With a shortfall the last lines read: *Price ₹40,000 · Loan ₹44,800 · Balance you owe ₹4,800, payable by 30/01/2027* (or *waived*).

**Your copy adds**: today's market rate and value, your margin, photos, approver, staff, hold-until date.

### 6.4 Cases

| # | Case | What happens |
|---|---|---|
| B1 | Sells all | Ticket closed |
| B2 | Sells some, takes the rest | Allowed if the rest is covered or dues are cleared |
| B3 | Several tickets | One sitting, one receipt, tickets listed |
| B4 | Also has udhari | Offer to clear it from the difference |
| B5 | Wants new jewellery instead of money | Difference goes on the new bill |
| B6 | Packet is with a vendor | Recall and pay-off first; receipt later |
| B7 | Price below principal | Owner approves the loss |
| B8 | Customer refuses the rate | Loan continues; nothing recorded |
| B9 | Ownership doubt | Refused |
| B10 | Nominee or heir | Papers, then as above |
| B11 | Changes their mind | Reverse within your set days if the metal is not melted: dues come back, price is returned |
| B12 | Silver | Same, with silver rate |

### 6.5 How to do it today (tried: the drawer comes out exact)

1. Release the girvi, taking the full dues as **cash**.
2. Old Gold & Silver → buy from the same customer, **cash payout** of the agreed price.
3. Hand over only the difference. In the test: price ₹60,000, dues ₹44,826.67, drawer down ₹15,173.33.
4. Mark the girvi handed over, and keep a signed declaration on paper saying the shop bought the ornaments.

If the price is less than the dues, take the shortfall in cash at step 3. Today's money totals will look larger by the dues, because both entries pass through cash.

---

## 7. Language and wording

- Each paper prints **Hindi, English or both**, set for the shop and changeable per customer.
- Money in figures **and words** in both languages; weights to three decimals; dates as 30/12/2026.
- Plain words, the same everywhere: मूलधन Principal · ब्याज Interest · छूट Discount · जमा Paid · बाकी Balance · वज़न Weight · शुद्धता Purity · भाव Rate · पर्चा Ticket · रसीद Receipt.
- No codes on paper (`CASH_PAYOUT`, `COMPOUND_YEARLY` become words).
- **Terms and declarations are yours to edit** per paper, with a preview. The girvi terms already mention placing ornaments with a financier; it moves to its own line with a tick, so consent is clear.
- WhatsApp sends the same facts as the paper, never shop-only ones.

---

## 8. Data, stages and choices

**Data (additions only):** a paper register (type, number, record, language, saved content, prints, cancelled); buy-back record; customer's language; per-paper terms and field switches.

**Stages**, added to Part 10 section 14:

| Stage | Contents | Done when |
|---|---|---|
| 10A | Also: hide value on the girvi ticket (D1), receipt for girvi money (D4) | Customer copy shows no value; every girvi receipt prints |
| 10K | Paper engine and register, all papers in section 4, two copies, languages | A test proves no shop field reaches a customer copy |
| 10L | Buy-back (section 6) | B1 to B12 as tests |

10K and 10L come straight after 10B, before the screens, because every module prints.

**Choices** (recommended first), numbered after Part 10's:

15. Value on the girvi ticket: **hidden** / shown.
16. Language: **Hindi first with English** / Hindi / English.
17. ID number on papers: **last 4 digits** / full.
18. Bought-back ornaments: **old-metal stock, keep chosen pieces for resale** / always melt.
19. Buy-back approval: **owner PIN** / manager too.
20. Sending papers: **WhatsApp text now** / add a library for picture or PDF.
