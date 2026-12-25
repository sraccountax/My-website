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
