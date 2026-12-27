# R231 (on R230): defects and test gaps

| ID | Where | Actual | Cause | Fix | Evidence | Status |
|---|---|---|---|---|---|---|
| V-66 | Light theme, the count badge on the open menu group | 1.66:1 contrast | Active-item text colour reached the badge | Badge text kept dark (10.17:1) | `../p2/q8-axe/` | Fixed in R231; verified in round r231c |
| V-67 | Amount fields | "0x10" = $16, "1e3" = $1,000, 1.005 → 1.00 | `Number()` and binary rounding | Decimal-text reading, half up | `tegh-src/tests/money.test.mjs` | Fixed in R231; verified in round r231c |
| V-68 | Payroll › Payroll Registers (any field-grid form with From / To) | Sometimes From and To beside their date fields while Employee and Quick Period sit under their labels (11 px offset; crawl r231a, dark, 1440 px; also G-25 in R228) | The R26 rule in `tegh-activity-r22.js` that puts From / To beside their field looks only at bare label text; the required-field dot wraps that text; which of the two ran first decided the layout | Required fields' labels stay stacked whichever runs first (first version, which stacked every field-grid label and read wrapped words, was withdrawn: crawl r231b showed it put the required From / To of India TDS and TCS beside their fields) | `v68-payroll-registers-r231a.png`; `v68-logic.mjs` (Payroll Registers and TDS and TCS; old rule, bare text: From/To INLINE; new rule: stacked in every case); `r231-v68.patch` | Fixed in R231; verified in round r231c |
| V-69 | Profile menu › Light / Dark / System | The previously chosen button stayed highlighted for 50–313 ms after a new choice (longer on a slow connection); gate r231b TH-01 read it after 400 ms | The click handler redrew the menu only after the server save returned | The chosen button is shown as selected at once and again after the save | `v69-pressed-probe.mjs`: before 53–313 ms, after 0 ms (10/10); TH-01 now reports the selected buttons | Fixed in R231; verified in round r231c |
| V-70 | Any number amount field (found on Payroll › Quick Calculation) | With R231, "1e3" is refused (V-67) but with no message: the form check accepts "1e3" as a number, the amount reader then refuses it, and nothing is shown (browser page error only) | A browser number field treats "1e3" as valid; the refusal was thrown before the screen's own error handling | R232: a number field holding an exponent is marked invalid with "Enter the amount as digits, for example 1000.00." so the form stops with that message; a refusal no screen handles is shown as a message | `v70-browser-probe.mjs` on gate2: before, "1e3" gave no request, no message, 1 page error; after, the field shows the message, no request, 0 page errors; "1.005" stopped by the field's 2-decimal step (browser message); 1000 and 0.5 sent as 100000 and 50 cents. Unit checks in `tegh-src/tests/money.test.mjs` (2082 checks, 0 failures) | Fixed for R232 (in test) |

## Test gaps
| ID | What happened | Fix |
|---|---|---|
| G-25 | (R228) one crawl showed Payroll Registers dates beside their labels; not reproduced in 14 opens | Explained by V-68 (a timing race between two scripts); fixed in R231 |
| G-35 | Gate r231a, 76-r198 UI-03: forcing a click on the hidden Dark radio of Preferences, at the moment the form first appeared, did not change it. Not reproduced in 3 reruns of the suite or 50 forced and real-mouse probes (the app keeps a choice made right after opening). Root cause not proven; the test acted before the page reported it had finished loading, which a person cannot do. | The test waits until the Preferences page is no longer busy, clicks the visible label as a person does, and checks the choice; 5 runs of the suite: 11/11 each. |
| G-36 | (My error, 27 Dec 22:17 IST) While building R232 I ran `mv R231-CHANGES.md /dev/null` as root, which replaced the /dev/null device with a regular file for a few seconds. | Device recreated at once (`mknod -m 666 /dev/null c 1 3`, checked with a write and a read). The Q7 screenshot run on gate2 continued normally; no gate or gate2 round was running. Files are deleted with `rm`, never moved to /dev/null. |
| G-37 | Q7 R230 vs R232 on gate2: Budgets, Fixed Assets and Recurring (dark) showed "This Page Could Not Load" in the R232 shots; Day Book was caught while still loading | Starting gate r232a on the first server at 16:48 UTC ran its reset, which restarts PHP-FPM; both test servers share it, so gate2 answered 503 for 2 s (apache-error.log: php8.3-fpm.sock missing 16:48:02-03; new FPM master 16:48:03). Not a product fault. gate-only-resume.sh and round-both-resume.sh now refuse to start while a gate2 browser check (q7, q8, q9, q11, probes) runs; the Canada light and dark Q7 sets were taken again. |

## Round r231a (first R231 ZIP, sha c6db5c6c, without V-68)
- Gate: 1399 PASS, 1 FAIL (UI-03, G-35), 14 INFO. Gate2: 0 server errors, v58 80/80 201, 2458 screens; findings: V-68 (new), two "slow screen" notes gone. Superseded by r231b on the final R231 ZIP.

## Round r231b (R231 ZIP c7ac67b8, first V-68 version)
- Gate: 1399 PASS, 1 FAIL (TH-01, V-69), 14 INFO; the theme suite then passed 3 times in a row. Gate2: 0 server errors, v58 80/80 201, 2458 screens; Payroll Registers no longer misaligned, but the India-edition TDS and TCS screens (4 crawled views) showed Type / From / To misaligned: the first V-68 version, now replaced.

## Round r231c (final R231 ZIP 8969cacd: V-66, V-67, V-68 second version, V-69)
- Gate: 1400 PASS, 0 FAIL, 14 INFO; per suite equal to the P2 round p2g2 (118 suites); no ENOTFOUND. `gate1-r231c/`
- Gate2: 0 server errors after seeding and during crawls, v58 80/80 201, 2458 screens; findings 102 = 102 against round p2g1, the same
  findings except two "slow screen" notes that swapped between runs (load, G-28). Payroll Registers and India TDS and TCS: no misalignment. `gate2-r231c/`
- Q8 axe on gate2 with R231: 0 violations on Canada light, dark and 390 px, UK, India and India edition (56–57 screens each). `q8-axe-r231c/`
- Browser amount check on gate2 (Payroll › Quick Calculation): found V-70 (above), fixed for R232.

