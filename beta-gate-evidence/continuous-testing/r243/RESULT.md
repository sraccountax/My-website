# R243 (bug fix V-79) — round r243a result

Package: Tegh-5_9_9-Build-5990-Schema-46-R243-V79.zip (sha256 46daa10c…), token 5990-r243-v79. Built on R242; only the V-79
fix in api/insights_r144.php (commit 9403e05). Changes: R243-CHANGES.md.
Round r243a ran on both local test servers, 29 Dec 2026, 17:24–19:03 IST. These are automated test-server checks, not IONOS checks.

| Check | R242 (r242a) | R243 (r243a) |
|---|---|---|
| Gate 1 totals | 1,414 PASS / 0 FAIL, 14 INFO | 1,414 PASS / 0 FAIL, 14 INFO |
| Gate 1 per suite (92 suites) | — | identical to R242 in every suite |
| Gate 1 path/header checks, UI runs | 45 PASS; 20 runs, 0 issues | 45 PASS; 20 runs, 0 issues |
| Gate 2 V58 | ok 80 / fail 0 | ok 80 / fail 0 |
| Crawl server errors (seeding, crawls) | 0, 0 | 0, 0 |
| Crawl screens | 2,458 | 2,458 (no screen lost or gained) |
| Crawl findings | 97 | 97 (0 new) |
| Runtime schema steps (tegh_gate, tegh_gate2) | not checked | 37 started, 37 completed in each DB |
| Clock pin | DB 2026-10-01 | DB 2026-10-01 |

## V-79 check
New stress company (fresh random ids). Tegh Intelligence says "Tegh noticed 406 things worth a look" in all 11 Canada setups;
406 = 393 tax-code cards + 13 others. The database has 393 customer and tax-code pairs with a mismatch, and no dismissals. The same
406 as on the r242a company with the fix swapped in, so the count no longer depends on how rows are stored.

## Control-count difference explained
Controls 117,588 → 124,120: Tegh Intelligence has about 580 more controls per Canada setup (the extra cards' Open / Not a Problem
buttons); Report Builder at 1920 px is now captured after loading (crawler fix), 28 controls as before r242a; Create Vendor paging
went back the other way. No other difference.

Verdict: R243 verified on the local test servers. V-79 closed. No open defects.
