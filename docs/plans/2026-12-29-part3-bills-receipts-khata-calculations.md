# Part 3 plan: Bills, receipts, export, Khata 360 and calculations

Date: 29 Dec 2026. **Plan only, no app code changed.**

"Ran" means the app's own function was called with test figures. "Code" means read in the code, not yet reproduced on screen.

---

## 1. What is wrong today

### 1.1 Calculations

| # | Fault | Proof | Effect |
|---|---|---|---|
| C1 | Paying ₹1 on a compound-interest udhari restarts the compounding | Ran: ₹1,00,000 at 2% for two years, yearly compound, interest ₹54,785. Same loan with ₹1 paid after a year: ₹48,826 | You lose about ₹6,000 of interest to a ₹1 payment |
| C2 | The accounts screen's profit and loss starts from 1 April of the **current calendar year** | Ran: on 15 January 2027 it starts about 1 April 2027 and ends 15 January | **From 1 January to 31 March 2027 it will show nothing** |
| C3 | A "percent" making charge of 1% entered as 100 is read as 100% | Ran: on ₹1,00,000 of metal, value 100 gave ₹1,00,000 making; value 101 gave ₹1,010 | A very large wrong charge |
| C4 | "Today" is taken in UTC in 23 files; some month starts are a day early | Code | Before 5:30 am entries and overdue dates use yesterday. I said earlier that the India date was fixed everywhere; it was not |
| C5 | Vendor girvi shows monthly interest only, never interest owed to date | Code | You cannot see what you owe a financier |
| C6 | Udhari interest is left out of a customer's net due | Code | Understated |
| C7 | Girvi and udhari count days differently (girvi counts the pledge day; udhari does not) | Code | Two answers for the same period |

### 1.2 Girvi counting rules (your choice, not a fault)

A month is 30 days and the pledge day counts. Ran, ₹1,00,000 at 2% simple:

| Period | Pro-rata days | Round up to month |
|---|---|---|
| 1 January to 1 February | 1.07 months, ₹2,133 | 2 months, ₹4,000 |
| 1 January to 31 December | 12.17 months, ₹24,333 | 13 months, ₹26,000 |

The two girvi calculators in the app give the same result in all four interest modes (ran).

### 1.3 Bills, receipts and export (code)

- There is **no print layout** at all. "Print" prints the screen.
- No bill or receipt can be downloaded as a PDF.
- The bill always has an HSN column. Tax lines are labelled "1.5%" and "3%" even if your GST setting differs.
- Girvi papers, the jangad challan and the old gold voucher have the shop name typed into the code. So do the WhatsApp messages.
- There is no receipt for: udhari payment, vendor girvi, cash voucher, day close, anything for a wholesaler. Order booking has no working printed slip.

### 1.4 Khata 360 (code)

- "Run Calculation & View Breakdown" calculates but does not open the breakdown tab.
- Opening another customer keeps the previous figures until the new ones arrive; if loading fails they stay, with no error.

---

## 2. One engine for every document

```
record → builder (one per document type) → document data → one renderer (A4, A5, 80 mm)
                                               ↓
                               saved copy, so a reprint is identical
```

- One **print layout**: only the document prints, never menus or buttons.
- The browser's page header and footer are suppressed, and the page title is set to the document number.
- Every document has its own number series, "DUPLICATE" on reprints and "CANCELLED" when reversed. Saved copies use the table that exists already.
- Cost and profit never appear on a customer document.

### 2.1 Columns appear only when needed

| Column or line | Shown only when |
|---|---|
| HSN, taxable value, CGST, SGST, IGST, GSTIN, tax words | the bill has GST |
| Stone weight and value | an item has stones |
| Making, wastage, hallmark fee | charged |
| HUID | an item has one |
| Old gold, advance, discount, round-off | the amount is not zero |

**Non-GST bill** (your usual case): titled "Bill" (an estimate is titled "Estimate"), with no tax column or tax line anywhere, on screen, print, PDF or Excel. Tax percentages on GST bills come from the rate actually used.

### 2.2 Hiding firm names

Settings, per document type: show shop name · address and phone · GSTIN · financier's name · customer's name.

| Document | Default |
|---|---|
| Sales bill | shop details shown |
| Girvi pledge ticket and receipts | **shop name and address hidden** |
| Vendor girvi slip | **shop name, financier's name and customer names hidden** |

The same choice applies to WhatsApp text and file names. You meant "firm names" may be yours or the financier's, so both can be hidden.

A pledge ticket without your firm name is weaker proof of the pledge for both sides, and some states require the lender's name and licence on it. You can switch it on for any document.

### 2.3 Every document and its contents

| Document | Contents |
|---|---|
| Sales bill / estimate | items, weights, rate, making, payments, balance, terms |
| Return or exchange note | original bill, items back, amount adjusted |
| Udhari receipt | amount, split into principal and interest, balance, next promise date |
| Girvi pledge ticket | number, date, customer, items with weight, purity and photo, principal, rate, interest mode, due date, signature |
| Girvi top-up, interest, release | period covered, amounts, balance; items returned and signature |
| Vendor girvi slip | packet number, date, items and weights, amount, rate, due date |
| Order booking and delivery | item, weights, price or rate rule, advance, promise date |
| Jangad challan | pieces, weights, return date, signature |
| Old gold voucher | item-wise weight, purity, deduction, value |
| Cash voucher | amount, party, purpose, signature |
| Wholesaler slips and statement | grams and rupees before and after |
| Customer statement | dated entries with running balance |
| Day close sheet | cash count, sales, collections, stock and metal |

### 2.4 Print, PDF, share

| Action | How |
|---|---|
| Print | A4, A5 or 80 mm roll |
| Save PDF | the print window's "Save as PDF" |
| Share the file on WhatsApp | the phone's share sheet. This needs one small library to turn the page into a file (your approval) |

The PDF library already in the project is not suited to Hindi: it tends to misplace vowel signs and split joined letters. So documents are laid out by the browser.

### 2.5 Export
One export service for Excel and CSV, using the same data and column rules as the screen: bills, udhari, girvi, payments, stock, statements, reports.

### 2.6 Template settings
Per document: paper size, which details to show, terms in Hindi and English, logo, live preview. This covers the template editor left unbuilt earlier; free drag-and-drop design is not included.

---

## 3. Situations covered

| Situation | Result |
|---|---|
| Long bill | Repeats the header; totals stay together |
| Long Hindi names | Wrap, never cut off |
| Settings changed after issue | Old documents reprint as issued |
| Cancelled bill | Prints with "CANCELLED" |
| No phone for the customer | Share is offered without a number |
| Shop details empty | Blank, never invented; a warning on screen only |
| Printer prints extra blank pages | Checked per paper size before release |

---

## 4. Khata 360

It moves into the customer page (Part 2, Udhari tab), with the list staying on the Udhari screen.
- "Run" opens the breakdown.
- Figures clear when you change customer; errors are shown.
- The breakdown's rows must add up to the totals (automatic test).
- What-if figures are clearly marked and never saved unless you choose.
- The statement prints through the document engine.

---

## 5. Calculations upgrade

| Change | Detail |
|---|---|
| **One interest engine** for girvi and udhari | Built on the girvi account calculation, which already handles payments. Paying never restarts compounding |
| Before switching | A report shows every open udhari with old and new figures. Nothing changes until you approve; each loan records which rule it uses |
| One counting rule | Month length, whether the first day counts, and part-month rule, in Settings. New loans only; old loans keep theirs |
| Making percent | Stored in one unit, no guessing |
| One India "today" | Used everywhere; a test fails if the old form returns |
| Financial year | Profit and loss starts 1 April of the current financial year |
| Vendor girvi | Interest to date, using the same engine |
| Billing rates | By purity, with the item's own making (Part 1, Stage A) |
| Money arithmetic | Whole-paise arithmetic inside the engine, as your project rules require |
| Worked examples | A table of cases you check by hand, then kept as tests |

### 5.1 Calculation code no screen uses
Old gold valuation, vendor girvi accrued interest, partial-release safety check, interest projection, simple-against-compound comparison, and two making-charge and profit helpers. Each will be connected or deleted. (Part release has its own check in the server.)

### 5.2 What was checked
Read: interest (girvi, udhari, vendor), billing and tax, money and weight, lending and release advice, touch and memo conversion, day close, opening balance, scale check. Not yet checked: report figures against the books, and the sums done inside screen files. That is part of Stage 3D.

---

## 6. Build stages

| Stage | Contents | Done when |
|---|---|---|
| 3-fix | Profit and loss year (C2), India date (C4), making percent (C3), Khata run button | Each has a test |
| 3A | Print layout and document engine, sales bill, non-GST columns | Prints on A4 and 80 mm |
| 3B | Firm-name hiding, girvi and vendor girvi papers | Names absent from print, PDF and message |
| 3C | Remaining documents, share, export, template settings | Every action has its paper |
| 3D | One interest engine, before-and-after report, reports checked against books | You approve the report |

**3-fix is small and should be done first; C2 starts to matter on 1 January.**

## 7. Recommended defaults (change any)
1. New loans use calendar months, then extra days ÷ 30, so a year is exactly 12 months.
2. Old udhari keeps its rule until you approve the before-and-after report.
3. Girvi papers hide your shop name; you can switch it on.
4. Add the sharing library.

## Sources
- [jsPDF fontkit package notes on Indian scripts](https://www.npmjs.com/package/jspdf-fontkit)
- [Web Share API](https://web.dev/articles/web-share)
- [CSS page size](https://developer.mozilla.org/en-US/docs/Web/CSS/@page/size)
