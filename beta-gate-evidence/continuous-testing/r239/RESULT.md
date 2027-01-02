# R239 (Stage 4) — round r239a result

Package: Tegh-5_9_9-Build-5990-Schema-46-R239-Stage4.zip (sha256 2b6a34d5…), token 5990-r239-stage4.
Round r239a ran on both local test servers, 29 Dec 2026, 06:26–08:00 IST. These are automated test-server checks, not IONOS checks.

| Check | R238 (r238a) | R239 (r239a) |
|---|---|---|
| Gate 1 totals | 1,399 PASS / 1 FAIL (R158, G-45 test-client gap; 4/4 on rerun) | 1,400 PASS / 0 FAIL, 14 INFO |
| Gate 1 per suite | — | same as R238 in every suite except R158 (1 FAIL → 4 PASS) |
| Gate 2 V58 | ok 80 / fail 0 | ok 80 / fail 0 |
| Crawl server errors | 0 | 0 |
| Crawl screens | 2,458 | 2,458 (no screen lost or gained) |
| Crawl findings | 116 | 101 (0 new; the gone ones are slow-screen timings from the loaded r238a run) |
| Runtime schema steps recorded (gate, gate2) | n/a | 36 started, 36 completed in each DB |

## Control-count difference explained
Controls 119,181 → 117,843. Almost all of it is Receivables › Create Customer at 390 px and 768 px. There, r238a captured
the customer table before paging applied, with 300 rows of Edit, Hold and Delete buttons, which gives 928 controls.
R237 (r237a) and R239 both captured the paged table with 100 controls. That makes the r238a capture the odd one: it was
taken under load (4,952 ms), not caused by an R239 change. The other per-screen differences are under 110 controls and
come from data rows (document numbers and dropdown options) that differ between seeded runs.

## Q7: Site & Release Settings (the only intended visual change)
q7/q7-r239-site-1440.png and q7/q7-r239-site-390.png: the "Shared screen parts" card is gone. The India Edition card
spans the full row (grid-column 1 / -1; width equals the row width at 1440 and 390 px). There's no empty half-row, and
the page has no script errors. The R238 and R239 top-of-page screenshots from the gate are identical.

Verdict: R239 verified on the local test servers. No open defect.
