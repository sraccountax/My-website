# R242 (bug fix V-78) — round r242a result

Package: Tegh-5_9_9-Build-5990-Schema-46-R242-V78.zip (sha256 f729fe37…), token 5990-r242-v78. Built on R241; only the V-78
sidebar fix in assets/tegh-activity-r22.js (commit f04f833).
Round r242a ran on both local test servers, 29 Dec 2026, 15:16–16:50 IST. These are automated test-server checks, not IONOS checks.

| Check | R241 (r241a) | R242 (r242a) |
|---|---|---|
| Gate 1 totals | 1,414 PASS / 0 FAIL, 14 INFO | 1,414 PASS / 0 FAIL, 14 INFO |
| Gate 1 per suite (92 suites) | — | identical to R241 in every suite |
| Gate 1 path/header checks, UI runs | 45 PASS; 20 runs, 0 issues | 45 PASS; 20 runs, 0 issues |
| Gate 2 V58 | ok 80 / fail 0 | ok 80 / fail 0 |
| Crawl server errors | 0 | 0 |
| Crawl screens | 2,458 | 2,458 (no screen lost or gained) |
| Crawl findings | 97 | 97 (0 new) |
| Runtime schema steps | 37 / 37 | not checked: both databases were reset by round r243a before I queried them |
| Clock pin | DB 2026-10-01 | DB 2026-10-01 |
| V-78 sidebar check on the deployed package | — | Guided 24/24, Canada 56/56, UK 56/56, India edition 57/57, 0 script errors |

## Control-count difference explained
Controls 117,828 → 117,588. See DEFECTS.md: the Tegh Intelligence count (120 → 115) led to defect V-79; Report Builder at 1920 px
was captured mid-load (crawler wait list fixed); Create Vendor paging; seeded ids.

Verdict: R242 verified on the local test servers. V-78 closed. New defect V-79 found in the comparison; fix built as R243 and its
round r243a is running.
