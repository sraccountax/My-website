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
