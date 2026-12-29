# R241 (bug fix V-77) — round r241a result

Package: Tegh-5_9_9-Build-5990-Schema-46-R241-V77.zip (sha256 dff4812a…), token 5990-r241-v77. Built on R240; only the V-77
rupee-format fix (commit 0e2c9cb).
Round r241a ran on both local test servers, 29 Dec 2026, 10:22–11:56 IST. These are automated test-server checks, not IONOS checks.

| Check | R240 (r240a) | R241 (r241a) |
|---|---|---|
| Gate 1 totals | 1,414 PASS / 0 FAIL, 14 INFO | 1,414 PASS / 0 FAIL, 14 INFO |
| Gate 1 per suite (92 suites) | — | identical to R240 in every suite |
| Gate 1 path/header checks, UI runs | 45 PASS; 20 runs, 0 issues | 45 PASS; 20 runs, 0 issues |
| Gate 2 V58 | ok 80 / fail 0 | ok 80 / fail 0 |
| Crawl server errors (seeding, crawls) | 0, 0 | 0, 0 |
| Crawl screens | 2,458 | 2,458 (no screen lost or gained) |
| Crawl findings | 98 | 97 (0 new) |
| Runtime schema steps (tegh_gate, tegh_gate2) | 37 / 37 | 37 started, 37 completed in each DB |
| Clock pin | DB 2026-10-01 | DB 2026-10-01 |

## Control-count difference explained
Controls 118,545 → 117,828. Lost and gained counts match screen by screen except Reports › Tegh Intelligence (331 → 251) and
the dashboard button text: the seeded data gave "Tegh noticed 120 things" this run against 160 in r240a (earlier rounds 113–139),
so there are fewer insight rows. The other differences are seeded ids (document numbers, bank transaction ids). Payables › Create
Vendor at 1440 px went 100 → 209 because this run captured the vendor list before paging (the r239a effect, the other way round).
None of these comes from the V-77 change.

V-77 itself was checked in the browser on the gate before the round (IN4 Returns at 1440 and 390 px: ₹2,88,500.00, axes −₹1L to
₹4L; India demo ₹28,92,600; Canadian company unchanged) and by v77-inr-format.test.mjs (32) and amount-text.test.php (1,045).

Verdict: R241 verified on the local test servers. V-77 closed. No open defects.
