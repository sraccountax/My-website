# R240 (Stage 5) — round r240a result

Package: Tegh-5_9_9-Build-5990-Schema-46-R240-Stage5.zip (sha256 a8b9eb14…), token 5990-r240-stage5.
Round r240a ran on both local test servers, 29 Dec 2026, 08:33–10:05 IST. These are automated test-server checks, not IONOS checks.

| Check | R239 (r239a) | R240 (r240a) |
|---|---|---|
| Gate 1 totals | 1,400 PASS / 0 FAIL, 14 INFO | 1,414 PASS / 0 FAIL, 14 INFO |
| Gate 1 per suite | — | same as R239 in every suite, plus new checks: MONITOR 10 → 11 (MO-11 config file exposure), Q11 4 (random-operation invariants and tamper control), TAXDATE 9 (future-dated tax rates) |
| Gate 2 V58 | ok 80 / fail 0 | ok 80 / fail 0 |
| Crawl server errors | 0 | 0 |
| Crawl screens | 2,458 | 2,458 (no screen lost or gained) |
| Crawl findings | 101 | 98 (0 new) |
| Runtime schema steps recorded (gate, gate2) | 36 / 36 | 37 started, 37 completed in each DB (new runtime.p6.tegh_tax_rate_changes_schema) |

## Control-count difference explained
Controls 117,843 → 118,545. Intended: the demo dashboard Country menu (one new dropdown on client-dashboard-demo in every
config). The rest are data rows (document numbers, ids, insight counts 125 → 160) that differ between seeded runs.
Payables › Create Vendor at 1920 px went 209 → 100 because r239a captured the vendor list before paging applied; r240a
matches every other width (100). The crawl opens the Tax codes list but not a single code, so the Rate changes card is
covered by TAXDATE TD-01..TD-09 and the browser checks in stage5/TAX-RATE-DATES.md, not by the crawl.

Verdict: R240 verified on the local test servers. Open defect: V-77 (INR number format on the new dashboard, pre-existing,
not an R240 change), fixed in source and going out separately as R241.
