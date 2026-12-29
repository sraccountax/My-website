# R244 (bug fix V-80) — round r244a result

Package: Tegh-5_9_9-Build-5990-Schema-46-R244-V80.zip (sha256 25ffd493…), token 5990-r244-v80. Built on R243; only the V-80 fix in
assets/tegh-activity-r22.js and assets/tegh-registers-r23.js (commit 75feb59). Changes: R244-CHANGES.md.
Round r244a ran on both local test servers, 29 Dec 2026, 21:01–22:41 IST. These are automated test-server checks, not IONOS checks.

| Check | R243 (r243a) | R244 (r244a) |
|---|---|---|
| Gate 1 totals | 1,414 PASS / 0 FAIL, 14 INFO | 1,414 PASS / 0 FAIL, 14 INFO |
| Gate 1 per suite (92 suites) | — | identical to R243 in every suite |
| Gate 1 path/header checks, UI runs | 45 PASS; 20 runs, 0 issues | 45 PASS; 20 runs, 0 issues |
| Gate 2 V58 | ok 80 / fail 0 | ok 80 / fail 0 |
| Crawl server errors (seeding, crawls) | 0, 0 | 0, 0 |
| Crawl screens | 2,458 | 2,458 (no screen lost or gained) |
| Crawl findings | 97 | 99 (2 new: "slow screen" Collections, see V-81) |
| Runtime schema steps (tegh_gate, tegh_gate2) | 37 / 37 each | 37 started, 37 completed in each DB |
| Clock pin | DB 2026-10-01 | DB 2026-10-01 |

## V-80 check (deployed R244, after the round)
Strengthened sidebar check (the white-bar item must be the clicked item, no stray white bar): Guided 24/24, Canada 56/56,
United Kingdom 56/56, India edition 57/57, 0 script errors. On R243 the same check failed Create Vendor and Create Customer.
V-80 closed.

## New finding: V-81
Advanced accounting › Collections measured 9,556 ms (phone, 390) and 8,654 ms (tablet, 768), over the crawl's 8-second limit. Not
caused by R244: the same timing with R243's scripts served in place (5.0–5.4 s settled in both). The screen was slow in every earlier
round (3.8–7.9 s) and only crossed the limit this time. Cause and fix: ../r245/DEFECTS.md (R245).

Controls 124,120 → 123,982: Create Vendor and Create Customer screens no longer differ by run; no other screen changed.

Verdict: R244 verified on the local test servers. V-80 closed. V-81 open (pre-existing), fixed in R245.
