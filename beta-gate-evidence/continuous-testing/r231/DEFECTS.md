# R231 (on R230): defects and test gaps

| ID | Where | Actual | Cause | Fix | Evidence | Status |
|---|---|---|---|---|---|---|
| V-66 | Light theme, the count badge on the open menu group | 1.66:1 contrast | Active-item text colour reached the badge | Badge text kept dark (10.17:1) | `../p2/q8-axe/` | Fixed in R231; round r231c pending |
| V-67 | Amount fields | "0x10" = $16, "1e3" = $1,000, 1.005 → 1.00 | `Number()` and binary rounding | Decimal-text reading, half up | `tegh-src/tests/money.test.mjs` | Fixed in R231; round r231c pending |
| V-68 | Payroll › Payroll Registers (any field-grid form with From / To) | Sometimes From and To beside their date fields while Employee and Quick Period sit under their labels (11 px offset; crawl r231a, dark, 1440 px; also G-25 in R228) | The R26 rule in `tegh-activity-r22.js` that puts From / To beside their field looks only at bare label text; the required-field dot wraps that text; which of the two ran first decided the layout | Required fields' labels stay stacked whichever runs first (first version, which stacked every field-grid label and read wrapped words, was withdrawn: crawl r231b showed it put the required From / To of India TDS and TCS beside their fields) | `v68-payroll-registers-r231a.png`; `v68-logic.mjs` (Payroll Registers and TDS and TCS; old rule, bare text: From/To INLINE; new rule: stacked in every case); `r231-v68.patch` | Fixed in R231; round r231c pending |

| V-69 | Profile menu › Light / Dark / System | The previously chosen button stayed highlighted for 50–313 ms after a new choice (longer on a slow connection); gate r231b TH-01 read it after 400 ms | The click handler redrew the menu only after the server save returned | The chosen button is shown as selected at once and again after the save | `v69-pressed-probe.mjs`: before 53–313 ms, after 0 ms (10/10); TH-01 now reports the selected buttons | Fixed in R231; round r231c pending |
## Test gaps
| ID | What happened | Fix |
|---|---|---|
| G-25 | (R228) one crawl showed Payroll Registers dates beside their labels; not reproduced in 14 opens | Explained by V-68 (a timing race between two scripts); fixed in R231 |
| G-35 | Gate r231a, 76-r198 UI-03: forcing a click on the hidden Dark radio of Preferences, at the moment the form first appeared, did not change it. Not reproduced in 3 reruns of the suite or 50 forced and real-mouse probes (the app keeps a choice made right after opening). Root cause not proven; the test acted before the page reported it had finished loading, which a person cannot do. | The test waits until the Preferences page is no longer busy, clicks the visible label as a person does, and checks the choice; 5 runs of the suite: 11/11 each. |

## Round r231a (first R231 ZIP, sha c6db5c6c, without V-68)
- Gate: 1399 PASS, 1 FAIL (UI-03, G-35), 14 INFO. Gate2: 0 server errors, v58 80/80 201, 2458 screens; findings: V-68 (new), two "slow screen" notes gone. Superseded by r231b on the final R231 ZIP.

## Round r231b (R231 ZIP c7ac67b8, first V-68 version)
- Gate: 1399 PASS, 1 FAIL (TH-01, V-69), 14 INFO; the theme suite then passed 3 times in a row. Gate2: 0 server errors, v58 80/80 201, 2458 screens; Payroll Registers no longer misaligned, but the India-edition TDS and TCS screens (4 crawled views) showed Type / From / To misaligned: the first V-68 version, now replaced.
