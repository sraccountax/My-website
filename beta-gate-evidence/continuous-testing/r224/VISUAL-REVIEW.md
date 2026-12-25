# R224 visual review (screens looked at by eye, 1440 px unless stated)

Each item: screen · what a premium product would show · what Tegh shows · class (systemic if the same component is used elsewhere).

| ID | Screen | Finding | Class | Status |
| --- | --- | --- | --- | --- |
| V-01 | Banking › Match and Post | "Review Excluded Lines" button touches the last line of the instruction text in the empty detail panel | Spacing | OPEN |
| V-02 | Banking › Match and Post | Row Actions button sits between description and amount, so descriptions are cut ("POS Purchase, Stapl…"); actions belong at the row end | Table layout | OPEN |
| V-03 | Banking › Match and Post | Empty detail panel is a 654 px box around one short prompt | Density | OPEN |
| V-04 | Banking › Bank General Ledger (and other registers using the same table) | Reference column repeats the entry number on every line (GJ-004 / GJ-004), wasting width and wrapping descriptions to three lines | Redundant information, systemic | OPEN |
| V-05 | Banking › Bank General Ledger | Row backgrounds stop ~100 px before the table's right edge while grid lines continue | Alignment, systemic | OPEN |
| V-06 | Banking › Bank General Ledger | Header filters wrap to two lines ("To" alone on the second); the currency box has no visible label | Layout | OPEN |
| V-07 | Registers | Drag handles on every column heading and "fixed for performance" in the footer read as developer detail | Polish, systemic | OPEN |
| T-01 | Crawler | The crawler's browser was not on the shifted test clock (To date 25 Dec while the server date is 1 Oct) | Test fault | FIX in crawler |
| V-08 | Dashboard | "Money in and Out" chart still "Loading posted period…" with empty Money in / Money out / Profit tiles when captured | Loading state | OPEN (check after load) |
| V-09 | Banking › Manage Bank Accounts | Empty 38 px frame on every role and size: the accounts were cut off (the R221 "frame stops after the last account" rule let it shrink to nothing). MR-17 passed because it only checked the frame's bottom | Layout regression, test too weak | FIXED: frame sized to its accounts; MR-17 now also requires the accounts to be visible (FAIL without the fix: 0 of 2 shown; PASS with it) |
| V-10 | Banking › Bank Transaction Report | Two Download menus (beside the title and beside + Add Transaction); Bank Account column wraps "Business Chequing" | Duplicate control | OPEN |
| V-11 | Receivables › New Customer Document | Line grid: product, tax and GL account selects cut ("— Custom line -", "Auto · ON 13", "4000 · Service Re") | Column widths | OPEN |
| V-04 | (update) | Bank and GL ledgers now show the source reference (EFT 2, CHQ 1003; 897 of 1,019 lines) and never the entry number again; 0.6 s for 1,019 lines | | FIXED |
| V-05 | (update) | Shaded rows' pinned actions cell now takes the row colour | | FIXED |
| V-01, V-02 | (update) | Panel button spaced; Match and Post row menu is a ⋯ icon on the description line (R186 placement kept) | | FIXED |
| V-12 | Collection Drafts, Document Intake | Summary tile labels broke mid-word ("AUTOMATI / C SENDS") | Text wrapping, systemic | FIXED (tiles wider, labels break between words) |
| V-13 | Customer Invoice & Note Register (16 columns) | At 1440 px the pinned Actions column covers the end of Total Amount, so totals look cut ("31,977.3") | Default column set too wide | OPEN: proposal, default columns that fit at 1440, the rest one click away in Columns |
| V-14 | Payables › Invoice Intelligence | A "Check the document / Choose the vendor" message is left over the page when it opens | Stray message | OPEN |
| V-15 | Registers (Vendor Invoice & Note Register) | A 120-character vendor name with no spaces ran across the Date and Due Date columns | Overflow, systemic | FIXED (text cells wrap inside their column) |
| V-16 | Inventory › Stocked Items (inventory off) | The page says inventory is off but still offers add-product, tracking and location forms | Confusing state | OPEN |
| V-17 | General Ledger › Day Book (All time) | Still "Generating Current Report" when captured | Loading / speed | OPEN (time it) |
| V-18 | Banking › Manage Bank Accounts | Each account repeats "Institution Not Available · Account Number Not Available" and "Not Available" four times | Wording, density | OPEN |
| V-11 | (update) | Document line selects show "— Custom line —", "Auto · ON 13%", "4000 · Service Revenue" | | FIXED |
| T-02 | Crawler | The crawler blocked report "Show" requests that are reads, so inventory reports showed "Not saved" | Test fault | FIX in crawler |
| V-19 | Advanced › Collections | The Recommended column showed a bare lowercase "final" (and "firm", "friendly") | Wording | FIXED ("Final notice", "Firm reminder", "Friendly reminder") |
| V-20 | Bank Reconciliation Report at 390 px | Date filters cut to "01/01/20" | Phone layout | OPEN |
| V-21 | Bank General Ledger, Bank Transaction Report at 390 px | "From" label floats above the wrong column; "To" alone on its line | Phone layout, systemic report filters | OPEN |
| D-01 | Dark theme (11 sheets) | No contrast or colour problems seen on the reviewed screens; amounts, badges and headings readable | Review | OK |
| V-10 | (update) | Bank Transaction Report: one Download menu (beside Generate Report, as R183 placed it); R183 suite 5/5 | | FIXED |
| V-14 | (update) | Not on Invoice Intelligence itself: the message came from the sweep's click on the previous screen (absent in every run without the sweep) | | EXPLAINED |
| T-02 | (update) | Inventory report Show is a read (GET); the "Not saved" message was left from an earlier screen in the sweep | | EXPLAINED |
| T-03 | Crawler | In the sweep run the Reports catalogue's report cards could not be clicked after the sweep had changed the catalogue's saved filters; the sweep now skips the catalogue screen | Test fault | FIXED in crawler |
| V-22 | Receivables › Customer Ledgers at 390 px | 8.1–8.9 s to open on the large company (Bank reconciliation 8.5 s) | Speed | OPEN |
| V-23 | Top navigation › module "Open workspace" pages | Section cards 1,408 px wide with 16–26 % of the width used | Density | OPEN |
| V-20 | (update) | Phone report filters stack one per row with full dates (dd/mm/yyyy visible) | | FIXED |
| V-21 | (update) | From / To labels sit above their own field on Bank General Ledger and Bank Transaction Report at 390 px | | FIXED |
| V-13 | (update) | Default columns of the invoice and bill registers are chosen to fit the page width (least-used columns drop first: original document, rate, home currency, tax, due date, currency column, base total, then foreign total at 1280). Saved column choices are kept and Columns still offers every column. MR-68: R223 1,813 px table in a 1,164 px panel with 56 cell contents under Actions; R224 0 at 1280 and 1440 | | FIXED |
| V-18 | (update) | Bank account cards: one line "No institution or account number yet" when both are missing; "Latest Statement: None uploaded yet" replaces three Not Available fields; a statement with no recorded source says "Not recorded". USD and EUR accounts now also show their balance in their own currency (sum of posted lines in that currency: €1,975,373.00, US$2,710,528.00) beside the CAD book balance. MR-69 | | FIXED |
| V-06 | (update) | Bank General Ledger and Bank Transaction Report: the Currency filter has a visible label, inline with the other filters on desktop and stacked on phone. MR-69 | | FIXED |
| V-24 | Bank General Ledger rows | The pinned Actions column is empty on every row of this report (it carries only the column menu in the header) | Wasted width | OPEN |
| V-24 | (update) | Rows with no actions keep a 52 px pinned column holding the table menu (⋮, still labelled "Table actions"); registers with row actions unchanged. MR-70 | | FIXED |
| V-16 | (update) | Inventory off: Stocked Items keeps "Add a product or service" (products and services still save, verified in the database) and drops the reorder level, "Track an existing product" and Locations forms, with one line saying where they appear. Turning inventory on brings them back. MR-71 | | FIXED |
| V-17 | (update) | Day Book downloaded the report twice (4 MB screen copy, then the 9.9 MB complete register). The unused screen copy is skipped when the complete register is active: ready in 3.9 s instead of 5.0 s on 2,802 entries / 8,999 lines. Server time for the remaining download is about 2.3 s; it stays as the known cost of an all-time Day Book on this company. MR-72 | | FIXED (time recorded) |
| V-22 | (update) | Customer and Vendor Ledgers loaded the whole 6 MB workspace to list parties. New light GET customers / vendors (same parties, order and visibility as the workspace: id and name only for a stock keeper; another company refused 403). Customer Ledgers 3.7 s to 2.1 s, Vendor Ledgers at 390 px 1.6 s. MR-72 | | FIXED |
| V-25 | Receivables › Customer Ledgers | Dead end: only the Customer column was on screen; Email, Reference and the Open Ledger action were pushed past the page by a 120-character customer name with no spaces (Customer column 1,558 px). Same cause as V-15 in the classic table style. Text cells now wrap; emails stay on one line; Action column ends at x = 1,381 of 1,440. MR-72 | Systemic overflow | FIXED |
| V-26 | Registers, all | The pinned Actions cell was display:flex, so it was shorter than wrapped rows; its border sat mid-row and the stripe stopped short. Desktop cells are table cells again | Alignment, systemic | FIXED |
| V-27 | Customer / Vendor ledger | The ledger heading re-capitalised the customer name ("{{Template}} ${Injection}" for "{{template}} ${injection}"). Party names are shown as entered. MR-72 | Data shown altered | FIXED |
| V-03 | (update) | The empty detail pane is the expected master-detail state; its prompt is now centred in the pane's full height instead of sitting in the top third | | FIXED |
| V-08 | (update) | Not a product delay: the chart is ready 0.5–1.0 s after sign-in (large and empty company); the crawler captured too early. The crawler now also waits while a screen says "Loading posted period", "Generating current report" or "Preparing the complete report". Found while checking: an empty company read "you earned $0.00 more than you spent"; it now says "No income or expenses posted in these 6 months yet." | | EXPLAINED + copy FIXED |
| V-23 | (update) | Not reproduced on R224 at 1440 or 1920 px: module workspace cards lay out four per row and fill 74–99 % of the card width (the R223 capture predates the top navigation fit fix, TOP-01) | | NOT REPRODUCED |
| V-28 | Module workspace and settings cards | The "Open →" cue was 9 px. Now 12 px. MR-73 | Legibility | FIXED |
| V-29 | Receivables / Payables workspace | One report had three names: sidebar "AR Trial Balance", page "Customer Trial Balance" (kept, R167 decision), workspace card "Period Trial Balance" described as "Balances of every account". The card now uses the sidebar name and says it lists each customer's / vendor's balances. MR-73 | Naming consistency, accuracy | FIXED |
| V-30 | Guided › Bank Statements (and every warning-coloured text in light themes) | "Not uploaded" badges 3.91:1 (needs 4.5:1), found by the first-time journey's contrast check | Contrast, systemic colour token | FIXED (light-theme warning colour #74500a; 0 contrast issues on the page in light and dark) |
| V-31 | Guided › Reports › Profit and Loss | A first-time owner saw only dashes: Monthly columns from January put the only month with activity off-screen; "Net profit / (loss)" printed twice (Account and Account Name); "Selected-period total" cut in the Columns box | First-use clarity, duplicate label | FIXED (Guided defaults to one total column, saved choice kept, Full Accounting unchanged; label once; FTUX FT-16 checks all three) |
