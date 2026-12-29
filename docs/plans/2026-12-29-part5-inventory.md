# Part 5 plan: Inventory module

Date: 29 Dec 2026. **Plan only, no app code changed.** Findings are from reading the code, not from using the screens.

---

## 1. What is wrong today

| # | Problem | Effect |
|---|---|---|
| 1 | The stock list loads only the newest 100 items, with no next page | Older stock is invisible unless you search for it |
| 2 | Totals at the top are added from those rows only, and count a lot of 8 pieces as 1 | Totals are wrong once stock grows |
| 3 | Only three status filters (in stock, sold, on hold). Items on jangad, tray, repair or pledged cannot be listed | Hard to find where an item is |
| 4 | No sorting, no category or purity filter, no photo in the list | Slow to find things |
| 5 | Stock pages are scattered: list, overview, add, bulk add, SKU, hallmark, jangad, metal position, barcode | Many places, no clear path |
| 6 | Stock overview uses made-up rates if none are saved | A value that looks real but is not |
| 7 | Overview counts only "in stock" items; dashboard, list and metal position count differently | Figures disagree |
| 8 | Items can be edited or deleted freely, even when sold (Part 1B) | Records break |

---

## 2. New layout: one Stock page with tabs

**Stock** → tabs: **Overview · Items · Categories · Ageing · Movements · Stock check**
Buttons on every tab: **Add stock** · **Scan** · **Export**

Jangad, hallmarking and tags stay as their own screens, reached from the item and from the Stock menu.

### 2.1 Overview tab
- Cards: pieces, gold fine grams, silver fine grams, cost, value today (cost and value for owner and manager)
- "Where is my stock": showcase, tray, on approval, with karigar, repair, hallmarking, pledged
- Category bars (tap to open the items)
- Needs attention: low stock, old stock, missing photo, missing HUID, missing cost, not yet paid to the wholesaler

### 2.2 Items tab (the list)

**Three ways to view the same items**

| View | Best for |
|---|---|
| Table | computer work: many columns, sorting, selecting |
| Cards with photos | showing a customer on phone or tablet |
| Compact list | quick counting |

**Columns:** photo, tag, name, category, metal and purity, pieces, gross, net, fine, making, status, place, age, wholesaler, cost (owner and manager). You choose which show; the choice is remembered.

**Search and filter:** one search box (tag, name, HUID, SKU; scan adds here); chips for metal, purity, category, status, weight range, age, wholesaler, HUID yes or no, photo yes or no. Saved filters such as "22K bangles under 10 g".

**Sort:** newest, oldest, weight, tag, value.

**Totals bar** at the bottom: for **everything matching**, not only the rows on screen.

**Select and act:** print tags, change place, send on jangad, give to karigar, send to hallmarking, export, make an estimate. Delete is refused for items with a bill or a sale.

### 2.3 Item page
Tap an item: photo, weights, purity, place and status, then tabs:

| Tab | Shows |
|---|---|
| Details | all fields; **Correct item** with a reason for weight or purity |
| History | added → moved → jangad → sold → returned, with who and when |
| Money | cost, price today, making, profit if sold (owner and manager) |
| Source | wholesaler bill and whether its grams are still open |
| Tags | print or reprint |

### 2.4 Add stock (one flow instead of three)
1. **Source:** wholesaler bill, old stock, karigar, old gold.
2. **Items:** one at a time, or a fast grid (Enter moves to the next row), or paste from a sheet.
3. **Photos** from the phone camera.
4. **Check:** totals against the bill; duplicates flagged.
5. **Save and print tags.**
Drafts are saved; if the internet drops, nothing typed is lost.

### 2.5 Categories, Ageing, Movements, Stock check

| Tab | Contents |
|---|---|
| Categories | pieces, grams, average weight, reorder level per category |
| Ageing | 0–90, 90–180, 180–365, over 365 days; grams and cost locked in each |
| Movements | every change from the stock record, filtered by date and type; opening + in − out = closing |
| Stock check | scan each tag; the app lists found, missing and unexpected; weigh trays; save a signed result |

---

## 3. Situations covered

| Situation | What happens |
|---|---|
| Lot partly sold | Shows pieces and grams left |
| Same tag scanned twice | Counted once, with a notice |
| Scanned item shows as sold | Warning, with its bill |
| No photo | Plain placeholder and an "add photo" button |
| Thousands of items | Loaded in pages; totals worked out on the server |
| No rate today | Value shows "enter today's rate" |
| Staff login | No cost, no profit, no delete |

---

## 4. Algorithms and wiring

- **One stock figure service** used by this page, the dashboard, metal position and reports, built on the existing on-hand rule and movement record.
- **Check:** for every date, opening + in − out = closing, in pieces and milligrams.
- Age is counted from the date received, not the date typed.
- Value today = net weight × purity × today's rate; no rate means no value.

| Route | Returns or does |
|---|---|
| `GET /inventory` | paged items, all filters, sort, totals for all matches |
| `GET /inventory/facets` | counts for each filter chip |
| `GET /inventory/:id/history` | item story |
| `GET /inventory/overview` | cards, places, categories, attention |
| `GET /inventory/movements` | movement list with opening and closing |
| `POST /inventory/stock-check` | save a count |

---

## 5. Stages

| Stage | Contents | Done when |
|---|---|---|
| 5A | Server paging, sorting, filters and true totals | Totals match the database with 1,000 test items |
| 5B | New list with three views, item page | Works at phone and computer widths |
| 5C | Single add-stock flow | Ten items added without a mouse |
| 5D | Overview, ageing, movements, stock check | Movements tie out |

## 6. Recommended defaults
1. Table view on computers, photo cards on phones.
2. "Old stock" means over 365 days.
3. Staff can add stock only if you allow it (today: manager and owner).
