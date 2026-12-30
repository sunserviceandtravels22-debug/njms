# Part 10d: where is each piece?

Date: 30 Dec 2026. Part of Part 10. **Plan only, no app code changed.** "Read" means seen in the code; "Live" means counted in your records without changing them.

Screens: `mockups/2026-12-30-part10d.html` (made-up data).

Contents: 1 today · 2 research · 3 the idea · 4 placing at intake · 5 moving · 6 at the time of sale · 7 finding and counting · 8 scanning and labels · 9 every case · 10 how it connects · 11 data, stages, choices.

---

## 1. Today

| What | State | How known |
|---|---|---|
| Shop stock | **A piece has no place at all.** Nothing records where it is | Read |
| Trays | A tray is a list of categories. A piece is assumed to be in it | Read |
| Stock count | Expects **every** piece in stock, whichever tray or place you chose | Read |
| Girvi ornaments | Have a place, set when the loan is made | Read |
| Moving | No screen moves anything. The move function that exists does not change the ornament's place | Read |
| Place totals | The custody screen adds every past move, so one piece counts in each place it has been | Read |
| Your records | 1 stock record in hand, 0 trays, 4 saved places, 15 girvi ornaments held (2 with no place) | Live |

With so little stock entered, this is the cheapest time to set places up.

---

## 2. Research

What I found, from vendor pages and one reference site; treat prices and claims as quotes, not facts.

- Scanning one tag at a time is slow for a whole shop; RFID reads many at once, through trays and cases. It costs more per tag and needs a reader. [Comparison](https://www.wjewel.com/blog/rfid-vs-barcode-jewelry.php)
- A suggested counting rhythm: showcases at opening and closing, safe and memo goods weekly, one category a month, everything once a year. Many shops keep barcode at the counter and use RFID only for counting. A read shows a tag is there, not that the piece is, so hands-on checks stay. [Guide](https://www.wjewel.com/blog/jewelry-inventory-management.php)
- India, vendor quotes: jewellery RFID tags about ₹8–25 each, handheld readers ₹12,000–68,000, a counting tray about ₹53,000 plus GST. [Guide](https://www.indiarfidstore.com/rfid-resources/rfid-jewellery-inventory-anti-theft-guide-india), [tray](https://www.indiarfidstore.com/RFID-Smart-Tray)
- Reading codes with a phone camera from a web page works on Chrome for Android but **not on iPhone Safari** by default, and needs HTTPS. [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Barcode_Detection_API), [support table](https://caniuse.com/mdn-api_barcodedetector)

**Recommendation: barcode and QR now, built so RFID can be added later** as one more way of saying "this tag was seen here". With your stock at its present size, RFID would not pay.

---

## 3. The idea

### 3.1 Move the tray, not the pieces

```
Area            Unit               Tray / box          Pieces
Showroom   →    Showcase 1    →    T3 Rings 22K   →    NJ-000123, NJ-000131 …
Strong room →   Safe A        →    (the same tray at night)
```

A piece belongs to a tray. The tray has a place. Carrying the tray to the safe moves all 40 pieces with **one scan**. That is what keeps it easy enough to be used every day.

### 3.2 Three facts about each piece

| Fact | Meaning | Example |
|---|---|---|
| **Home** | Where it belongs | T3, Showcase 1 |
| **Now** | Where it was last put or seen | On the counter |
| **Outside** | If it is not in your keeping | With karigar Mohan |

The screen always gives one plain answer: **"T3 · Showcase 1 · since 10:05 · by Ravi"**, or **"With karigar Mohan since 3 Dec"**.

### 3.3 Places

- Up to three levels: **Area › Unit › Tray**. Use fewer if you like.
- Areas: showroom, counter, strong room, office, home, exhibition. Outside states (karigar, hallmarking, customer on approval, vendor, repair, refinery) come from what was done, not chosen by hand.
- Each place has a short code (`S1-T3`), a QR label, what it is for (**shop stock, girvi, or both**), an optional capacity and empty weight, and whether taking things out needs a PIN.
- Girvi packets and shop stock never share a tray.

### 3.4 Rules

1. A piece is in exactly one place, or outside, never both.
2. Every move is recorded: who, when, from, to, how. History is never edited.
3. **A sale is never blocked** because the record says the wrong place.
4. "Not placed yet" is allowed, and is always listed until placed.

---

## 4. Placing at intake

Every way stock comes in asks for a place, already filled in:

| Way in | Suggested place |
|---|---|
| Add one | The usual tray for that category, metal and purity |
| Add many | **Set once for all**; change single rows |
| Wholesaler bill, memo goods | Chosen on the receive screen; memo trays marked "not ours" |
| Back from karigar or hallmarking | Its old home |
| Old gold kept for resale | Old-metal box |
| Sales return | "To check" box, then home |
| Quick add while billing | The counter |
| Girvi | Locker slot for the sealed packet |

- **Scan first**: scan a tray's label, then every piece scanned or added goes into it.
- **Suggestion**: the app proposes the tray from your rules; says when it is full and offers the next.
- **Skip**: the piece goes to **To place**, a list with a count on the menu.

---

## 5. Moving

| Way | Steps |
|---|---|
| **Put here** | Scan the place, then scan pieces one after another |
| One piece | Scan piece → tap a recent place |
| Whole tray | Scan tray → scan where it goes |
| Many on screen | Select rows → Move |
| Automatic | Sale, return, approval, karigar, vendor, hallmarking move it for you |

### 5.1 Morning and night

Inside **day open and close**:

- **Open**: the list of trays that go to the showroom; scan or tick each.
- **Close**: each tray scanned back into the safe. A tray left out is named, with its pieces, before the day can be called closed. Weigh it there if you wish (tray weighing).

This gives you a daily check without a separate job.

---

## 6. At the time of sale

The place when selling is often not the place on record. The app takes what actually happens.

| Situation | What happens |
|---|---|
| Scan at billing | Shows the home tray; after the sale the piece leaves it |
| Record says safe, it is on the counter | Sale goes through; noted as "found at counter" |
| Several pieces on one bill | A fetch list sorted by place |
| "Show me rings under 8 g" | Search by category and weight, each with its tray |
| Pieces taken out to show | Optional **shown basket**: scan out; at the end each is sold or returned; anything not returned is named |
| Sold at home, at an exhibition, by phone | Choose "sold from" on the bill |
| Two counters | Each device has a default counter |
| Reserved for a customer | Moves to the reserved box; billing warns others |
| On approval | Outside, with the customer; returns to "To check" |
| Return or exchange | "To check" → weigh → home |
| Sale cancelled | Back to where it was |

Place codes are printed **only on your own papers** (fetch list, stock sheet), never on a customer's bill.

---

## 7. Finding and counting

**Find**: scan or type a tag, HUID or name. The answer shows photo, place, when and by whom, and the last five moves. If it is not there: **Mark found here**, or **Report missing**.

**Missing**: the last place, last person, who opened that tray since, and a search list of nearby trays. After your set time it becomes an alert; writing it off needs the owner.

**Count a place**: pick it, scan everything.

| Result | Action |
|---|---|
| Found, belongs here | Nothing |
| Expected, not scanned | Look, then missing |
| Scanned, belongs elsewhere | **Keep here** or **send home** |
| Unknown code | Set aside |
| Sold piece found | Flag to the owner |

**Weighing** uses the tray's real contents, so a shortfall names the likely piece.

| How often | What |
|---|---|
| Daily | Trays out and back at day open and close |
| Weekly | Safe and memo goods |
| Monthly | One category by scan |
| Yearly | Everything |

The app reminds, and shows each place's last count.

---

## 8. Scanning and labels

| Means | Works on | Note |
|---|---|---|
| USB or Bluetooth scanner | Every phone and computer (it types like a keyboard) | **Recommended at the counter** |
| Phone camera | Chrome on Android | iPhone needs a reading library; I will ask before adding one |
| Typing the code | Everywhere | Always possible |
| RFID, later | Reader needed | Same screens |

**Labels**: QR label sheets for areas, units and trays, printed from the app. Item tags stay as now; the place is not printed on them, because it changes.

**No internet**: scans are kept on the phone and sent when it returns, in order.

---

## 9. Every case

| # | Case | What happens |
|---|---|---|
| P1 | New piece, place chosen | Recorded at intake |
| P2 | New piece, place not chosen | To place list |
| P3 | Tray full | Says so; offers the next |
| P4 | Put in the wrong kind of tray (gold in silver) | Warns; allows with a reason |
| P5 | Shop stock into a girvi slot | Refused |
| P6 | Lot sold by weight, split over two boxes | Pieces and grams per box |
| P7 | Pair or set separated | Flagged; "with NJ-…" shown |
| P8 | Moved without scanning | Next count finds it; one tap fixes |
| P9 | Scanned into two places | Latest wins; history shows both |
| P10 | Tray renamed or removed | Code kept; contents must move first |
| P11 | Whole showcase rearranged | Move trays; pieces follow |
| P12 | Taken home | Owner PIN; listed until back |
| P13 | Sent to exhibition | Area "Exhibition"; return check |
| P14 | With karigar, hallmarking, repair | Outside, with date; overdue alert |
| P15 | On approval with a customer | Outside; return date |
| P16 | Returned to wholesaler or memo owner | Leaves stock and place |
| P17 | Melted or sent to refinery | Old-metal box, then out |
| P18 | Girvi packet to vendor | Outside: vendor; locker slot freed |
| P19 | Packet back | Slot suggested; scan in |
| P20 | Girvi released | Slot freed at hand-over |
| P21 | Bought back from a borrower | Girvi slot to old-metal box |
| P22 | Tag fallen off | Find by weight and photo; reprint |
| P23 | Two staff moving at once | Each move recorded in order |
| P24 | Stock entered long ago with no place | One sitting: scan tray, scan contents |
| P25 | Staff leaves | Their open baskets listed |
| P26 | Night close with a tray missing | Named; owner decides |
| P27 | Piece sold but still scanned later | Flag |
| P28 | No scanner, no camera | Tick lists on screen |

---

## 10. How it connects

| Module | Change |
|---|---|
| Add stock, add many, wholesalers, memo | Place field; scan-first |
| Billing | Home tray on each line, fetch list, shown basket, "sold from" |
| Item page, search | Where it is, history, mark found |
| Day open and close | Trays out and back |
| Tray weighing | Real contents instead of categories |
| Stock count | Per place |
| Orders, karigar, jangad, hallmarking, refinery | Set "outside" and back by themselves |
| Girvi, vendor girvi | Same places; packet and seal in a slot |
| Alerts | Not placed, not returned, tray left out, not counted |
| Dashboard | Pieces to place; outside, by where |
| Reports | Stock by place with weight and value (owner) |
| Activity log | Every move |
| Customer papers | Never show places |

**Permissions**: staff move and count; taking out of the shop, writing off and editing places need the owner or manager.

---

## 11. Data, stages, choices

**Data (additions):** places get a parent, code, purpose, capacity and empty weight; today's trays become places; each piece gets home and current place; a move history. Lots get a quantity per place.

**Stage 10M: places**, straight after 10A, while stock is small.

| Step | Contents | Done when |
|---|---|---|
| M1 | Places, labels, place at every intake, To place list | Every way in records a place |
| M2 | Put here, move tray, find, history | P1 to P11 as tests |
| M3 | Day open and close trays, counting by place, weighing by contents | A missing piece is named the same day |
| M4 | Billing: tray, fetch list, shown basket, sold from | A sale never blocks |
| M5 | Outside states from other modules; girvi slots | P14 to P21 |

**Choices** (recommended first), numbered after Part 10c's:

27. Levels: **Area › Unit › Tray** / trays only.
28. Trays checked in at day close: **yes** / no.
29. Shown basket: **for pieces above an amount you set** / all / off.
30. Scanning: **scanner at the counter, camera where it works** / camera only (needs a library).
31. A place at intake: **suggested, can skip** / compulsory.
32. RFID: **later, when counting takes over an hour** / now.
