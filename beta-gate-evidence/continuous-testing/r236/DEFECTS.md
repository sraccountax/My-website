# R236 (on R235b): defects

| ID | Where | Actual (R235b and earlier) | Cause | Fix | Evidence | Status |
|---|---|---|---|---|---|---|
| V-74 | Converting a foreign-currency amount to the base currency (every document, payment and journal in another currency; `api/books.php` convert_to_base_cents) and the India GST return lines in a foreign currency (`api/india_gst_returns_in4.php`) | For large conversions the base amount could be one cent too high: 5 of 200,000 random conversions across the supported range, e.g. 4,978.30 at a rate of 133,315.002765 gave 663,682,078.27 instead of 663,682,078.26; 619,321,695.17 at 0.598468 gave 370,644,216.27 instead of .26 | amount × rate was divided as a float, which holds whole numbers exactly only up to 2^53 (about 9×10^15); the exact integer path was used only when the product would overflow 2^63 | R236: the exact integer arithmetic (tegh_r181_convert_exact) is used whenever the product could exceed 2^53; smaller products keep the old calculation, so no existing result changes | `tegh-src/server/tests/fx-convert.test.php` (fixed cases) and `fx-convert-exact.py` (200,000 seeded cases checked with Python integers): before 5 differ, after 0 | Fixed in R236; verified in round r236 |

## Test gaps
| ID | What happened | Fix |
|---|---|---|
| G-44 | Gate r236a: IN2-06 and UI-01 failed (3 active GST registrations instead of 2). IN2-06 checks that a GSTIN with a wrong check character is refused and built it as '29' + PAN + '1Z0'; the PAN is random per run, and this time the correct check character was '0' (29AAACG6669K1Z0), so the "wrong" GSTIN was valid, was accepted (correctly), and left an extra registration; UI-01 counts the same rows. Database rows confirm it (`gate1-r236a-invalid/`). Not a product fault. | The test now takes the valid GSTIN and changes its last character to a different one ('0' or '1'). No other test builds a GSTIN without the check function. Gate rerun r236b. |

## Round r236a (ZIP c918e3ec)
- Gate2: 0 server errors after seeding and during crawls, v58 80/80 201, 2458 screens; findings 102 vs 101 (one load note on Collections at 768 px). `gate2-r236a/`
- Gate (first server): 1398 PASS, 2 FAIL (G-44, test data); rerun as r236b.
- Gate rerun r236b (clock pinned 2026-10-01, IN2-06 test data fixed): 1400 PASS, 0 FAIL, 14 INFO; per suite equal to r235b (118 suites); no ENOTFOUND. `gate1-r236b/`
- Server unit tests in CI (tegh-src/server/tests): fixed cases and 200,000 exact-checked conversions, 0 differences.
- R236 is verified on the test servers and ready on request.
