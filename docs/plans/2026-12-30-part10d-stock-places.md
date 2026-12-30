# Part 10d: where is each piece?

Date: 30 Dec 2026. Part of Part 10. **Plan only, no app code changed.** "Read" means seen in the code; "Live" means counted in your records without changing them.

Screens: `mockups/2026-12-30-part10d.html` (made-up data).

Contents: 1 today · 2 research · 3 the idea · 4 sub-places and dabba · 5 placing at intake · 6 moving · 7 at the time of sale · 8 finding and counting · 9 scanning and labels · 10 every case · 11 how it connects · 12 data, stages, choices.

---

## 1. Today

| What | State | How known |
|---|---|---|
| Shop stock | **A piece has no place at all.** Nothing records where it is | Read |
| Trays | A tray is a list of categories. A piece is assumed to be in it | Read |
| Shelf or drawer inside a vault | Only a free-text note on the place; not a place of its own. There is no dabba | Read |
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

### 3.1 Move the dabba, not the pieces

A shop has two kinds of thing, and the difference is what makes this easy:

| Fixed: stays put | Moves: carries pieces with it |
|---|---|
| Room, tijori (vault), almari, counter, showcase | Dabba (box), tray |
| Shelf or khana, daraj (drawer) | Thaili or potli (pouch), pudiya (paper wrap), haar or chudi stand |

```
Strong room › Tijori 1 › Daraj 2 › Dabba D-014 › Pudiya 3 › NJ-000123
```

A piece is in a dabba. The dabba is in a daraj. Carry the dabba to the counter and **one scan** moves everything inside it.

### 3.2 Three facts about each piece

| Fact | Meaning | Example |
|---|---|---|
| **Home** | Where it belongs | T3, Showcase 1 |
| **Now** | Where it was last put or seen | On the counter |
| **Outside** | If it is not in your keeping | With karigar Mohan |

The screen always gives one plain answer: **"Dabba D-014 (laal, payal) · Tijori 1 › Daraj 2 · since 10:05 · by Ravi"**, or **"With karigar Mohan since 3 Dec"**.

### 3.3 Places

- **As many levels as you need**, and you may skip any: a piece can sit straight on a shelf.
- Areas: showroom, counter, strong room, office, home, exhibition. Outside states (karigar, hallmarking, customer on approval, vendor, repair, refinery) come from what was done, not chosen by hand.
- Each place has a short code (`TJ1-D2`, `D-014`), a QR label, what it is for (**shop stock, girvi, or both**), an optional capacity and empty weight, and whether taking things out needs a PIN.
- Girvi packets and shop stock never share a tray.

### 3.4 Rules

1. A piece is in exactly one place, or outside, never both.
2. Every move is recorded: who, when, from, to, how. History is never edited.
3. **A sale is never blocked** because the record says the wrong place.
4. "Not placed yet" is allowed, and is always listed until placed.

---

## 4. Sub-places and dabba

### 4.1 Names, the way the shop says them

Ready types, each with your own names, and you can add more:

| Type | Example | Holds |
|---|---|---|
| Kamra (room) | Strong room, Showroom | tijori, almari, counter |
| Tijori (vault) / Almari | Tijori 1 | khana, daraj, dabba |
| Daraj (drawer) / Khana (shelf) | Tijori 1 › Daraj 2 | dabba, tray, pieces |
| Counter / Showcase | Counter 1, Showcase 2 | trays, stands |
| Dabba (box) | D-014 "Payal, laal" | smaller dabba, thaili, pudiya, pieces |
| Thaili / Pudiya | P-031 | pieces |
| Tray / Stand | T3 Rings | pieces |

A sub-place is a real place: **"Tijori 1 › Daraj 1"** and **"Tijori 1 › Khana 1"** are two different places inside one vault, each counted and searched on its own. Asking for "Tijori 1" shows everything under it.

### 4.2 The dabba

Each dabba has:

| | |
|---|---|
| **Number** | `D-014`, never reused. It is printed on the dabba |
| **Name and colour** | "Payal", red: how people actually point to it |
| **Photo** | Of the closed dabba and of it open |
| **Holds** | Metal, category, purity, weight or size range; shop stock or girvi, never both |
| **Room** | Number of pieces or grams; compartments if it has them |
| **Empty weight** | With lid and fixed lining |
| **Home** | Where it sits when not in use |
| **Seal** | Number, if sealed |

**The label never says where the dabba is**, because dabbas move. The app works the address out from where the dabba was last put. Fixed places carry their address on their label.

### 4.3 Making them

- "Tijori 1 has 4 daraj" creates `TJ1-D1` to `TJ1-D4` in one go.
- "10 new dabba in Daraj 2" numbers them and prints one sheet of labels.
- **First day**: add your rooms and vaults → number and label the dabbas → for each dabba, scan its label then everything inside → weigh it once. Do one vault a day if that is easier; the rest stay on the To place list.

### 4.4 Using them

| Action | Steps |
|---|---|
| Fill | Scan dabba → scan pieces |
| Take to the counter | Scan dabba → "Counter" |
| Take one piece out | Scan piece → it shows as out of D-014 |
| Put it back | Scan piece; the app already knows its dabba |
| Move to another daraj | Scan dabba → scan daraj |
| Put a pudiya or small dabba inside | Scan inner → scan outer |
| What is inside | Scan the dabba: list, weights, photo |
| Where is D-014 | Type the number: full address and who moved it |

A printed **lid slip** lists tag, name and weight of the contents (no prices), dated, so a dabba can be checked by eye.

### 4.5 Checking a dabba by weight

```
Should weigh = empty dabba + inner pudiya and thaili + pieces inside
```

Weigh it closed. If it matches within your allowance, it is checked in seconds. If not, the app lists the contents, and names the piece whose weight equals the difference. Each pudiya and thaili therefore has its own empty weight recorded.

For silver and small goods (payal, bichiya, nose pins) a dabba or thaili can hold a **lot**: a count and a total weight instead of one tag each.

### 4.6 The daily dabbas

Mark the dabbas that come out every day. Day open lists them to bring out, in the order of your daraj; day close lists them to put back, each with its home address.

### 4.7 Cases

| # | Case | What happens |
|---|---|---|
| Q1 | Dabba put in the wrong daraj | Next scan corrects it; history shows both |
| Q2 | Dabba scanned into itself or its own inner box | Refused |
| Q3 | Two dabbas with the same name | Allowed; numbers differ; colour and photo shown |
| Q4 | Label torn off | Reprint; same number |
| Q5 | Dabba broken or replaced | Move contents to the new one; old one retired, history kept |
| Q6 | Empty dabba | Listed as free |
| Q7 | Dabba full | Suggests another holding the same kind |
| Q8 | Wrong kind of piece for the dabba | Warns |
| Q9 | Girvi packet into a stock dabba | Refused |
| Q10 | Piece put back in a different dabba | Recorded; "home was D-014" |
| Q11 | Whole daraj cleared out | Move all its dabbas at once |
| Q12 | A daraj or shelf added or removed | Contents must move first |
| Q13 | Sealed dabba, seal intact | Counted as checked without opening |
| Q14 | Seal broken or number differs | Alert; count the contents |
| Q15 | Dabba taken home or to an exhibition | Owner PIN; listed until back |
| Q16 | Weight does not match | Count by scan; then missing |
| Q17 | Weight matches but pieces swapped | Found by the monthly scan count, which is why weighing alone is not enough |
| Q18 | Piece from a lot sold | Count and weight reduce |
| Q19 | Repair, order ready and girvi items | Their own dabbas, so shop stock never mixes with customers' goods |
| Q20 | Second branch later | Another top level; transfer between them |

## 5. Placing at intake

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

- **Scan first**: scan a dabba or tray label, then every piece scanned or added goes into it.
- **Suggestion**: the app proposes the tray from your rules; says when it is full and offers the next.
- **Skip**: the piece goes to **To place**, a list with a count on the menu.

---

## 6. Moving

| Way | Steps |
|---|---|
| **Put here** | Scan the place, then scan pieces one after another |
| One piece | Scan piece → tap a recent place |
| Whole tray | Scan tray → scan where it goes |
| Many on screen | Select rows → Move |
| Automatic | Sale, return, approval, karigar, vendor, hallmarking move it for you |

### 6.1 Morning and night

Inside **day open and close**:

- **Open**: the list of trays that go to the showroom; scan or tick each.
- **Close**: each tray scanned back into the safe. A tray left out is named, with its pieces, before the day can be called closed. Weigh it there if you wish (tray weighing).

This gives you a daily check without a separate job.

---

## 7. At the time of sale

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

## 8. Finding and counting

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

## 9. Scanning and labels

| Means | Works on | Note |
|---|---|---|
| USB or Bluetooth scanner | Every phone and computer (it types like a keyboard) | **Recommended at the counter** |
| Phone camera | Chrome on Android | iPhone needs a reading library; I will ask before adding one |
| Typing the code | Everywhere | Always possible |
| RFID, later | Reader needed | Same screens |

**Labels**: QR label sheets for areas, units and trays, printed from the app. Item tags stay as now; the place is not printed on them, because it changes.

**No internet**: scans are kept on the phone and sent when it returns, in order.

---

## 10. Every case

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

## 11. How it connects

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

## 12. Data, stages, choices

**Data (additions):** places get a parent (any depth), a type, code, colour, photo, seal, purpose, capacity and empty weight, and whether they move; today's trays become places; each piece gets home and current place; a move history. Lots get a quantity per place.

**Stage 10M: places**, straight after 10A, while stock is small.

| Step | Contents | Done when |
|---|---|---|
| M1 | Places at any depth, dabbas, labels, place at every intake, To place list | Every way in records a place; Q1 to Q12 |
| M2 | Put here, move tray, find, history | P1 to P11 as tests |
| M3 | Day open and close dabbas and trays, counting by place, weighing by contents | A missing piece is named the same day; Q13 to Q18 |
| M4 | Billing: tray, fetch list, shown basket, sold from | A sale never blocks |
| M5 | Outside states from other modules; girvi slots | P14 to P21 |

**Choices** (recommended first), numbered after Part 10c's:

27. Levels: **any depth, with dabba** (decided: you asked for this).
28. Daily dabbas and trays checked in at day close: **yes** / no.
29. Shown basket: **for pieces above an amount you set** / all / off.
30. Scanning: **scanner at the counter, camera where it works** / camera only (needs a library).
31. A place at intake: **suggested, can skip** / compulsory.
32. RFID: **later, when counting takes over an hour** / now.
