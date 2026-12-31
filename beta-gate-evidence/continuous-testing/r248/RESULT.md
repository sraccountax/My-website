# Round r248: the rebuilt test servers (31 Dec 2026, IST)

Package (test only, never shipped): `/srv/gate/Tegh-test-r248-rebuild.zip`, sha256 `8f584515…`, token `5990-r248-rebuild`, 505 manifest entries.
It is the R247 app plus Stage A A3b (`!important` removals) and A4 L1 (cascade layers), built by `tools/build-test-package.sh`.
All results are from the two test servers (synthetic data). Nothing was run on IONOS or production.

## Why four runs
The container was replaced, so both test servers were rebuilt from `scripts/gate-host-setup.sh` and `gate2-host-setup.sh`
(owner approved, 31 Dec). Each run found gaps in the rebuild, not in the app:

| Run | Start (IST) | Result | Cause | Fix |
|---|---|---|---|---|
| gate r248a | 18:02 | 1,367 pass, 10 fail | Older test copies on the host (G-16b, UI-13, B-08, W8-01, W13, W14); MC-05 test clock; DD-01 menu entrance animation | 7b920d4 (overlay into e2e/ and vol/, MC-05 calendar-year period, DD-01 ignores running animations) |
| gate2 r248a | 18:02 | 15 findings, 1 server error | R246 crawler fixes existed only as diffs; the 503 was my own php-fpm reload while gate2 ran | 5822461 |
| gate r248b, gate2 r248b | 19:37 | gate 1,355 pass, 3 fail; gate2 clean | The overlay matched files in every subfolder by name, so limits/seed.mjs replaced vol/seed.mjs: R161 seeded a 43,000-invoice company and hit its time limit (UI-03; FI-05/FI-10 owner controls ran on that company) | 907f995 |
| gate r248c | 21:33 | 1,379 pass, 0 fail; with the missing suites and the gate tail run afterwards: **1,411 pass, 2 fail** | 35 checks had not run: R215 not copied, 87-r216ui read axe-core from an old scratchpad, the host-only R217 suite was never committed, the gate tail (UI matrix, trap scan, upgrade) was not run | 7601c8e |

## Final state (gate r248c + gate2 r248b)
- Gate: 1,411 pass, 14 info, 2 fail (`gate1-r248c/summary.json`). The slow-query log had 0 entries.
- Gate tail: 45 path/header checks passed, 20 UI-matrix runs found 0 screens with issues, and 0 swipe traps at 390×844. UPG passed 13 of 13.
- Gate2: 12 crawl runs, 0 findings, 0 server errors; V58 80/80 (`gate2-r248b/`).
- Compared with r247a (1,414 pass): every area matches except R217. r247a ran a host-only `88-r217.mjs`, 10 checks, which was never committed and was lost with the old server. It is replaced by the two committed R217 review suites: R217BK, 8 pass, and R217RACE, 1 pass.

## Defects found
- **V-90** (UI-06, UI-07): label in name, WCAG 2.5.3. The sidebar brand, the beta notice and Edit Shortcuts had spoken names that did not contain their visible words. The rebuilt host's axe-core 4.14 reports this. Fixed in R249 (`../r249/R249-CHANGES.md`).
- **V-89**: the workspace runs out of memory with about 43,000 invoices (`DEFECTS.md`). The owner scheduled it with Stage B.
