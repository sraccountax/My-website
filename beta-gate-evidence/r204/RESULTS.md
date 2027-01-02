# R204 audit of R203: test results

Package: `Tegh-5_9_9-Build-5990-Schema-46-R204-Audit-Fixes.zip`. See `package/*.sha256` for its checksum; it has 463 files, and the file manifest verifies after unzip.
Host: the local HTTPS gate host, with synthetic companies and the clock pinned to 2026-10-01. This is **not** the IONOS deployment.

## Full gate: same host, same harness, baseline compared with R204
| Run | PASS | FAIL | INFO |
|---|---|---|---|
| R201 baseline (`results-r201`) | 1258 | 30 | 13 |
| R204 before the F-08 fix (`results-r204b`) | 1267 | 21 | 13 |

Twenty of R204's failures also fail on R201, with the same evidence, so they come from the harness or environment, not from R204:
- BS-07, BS-09, PW-01, WR-09, DI-SCAN, DD-01;
- e2e W8-01 and its cascade W13-01/02/03, W14-01;
- IN2-06, in2 UI-01, B-08 (performance), RT-04, RT-13, BT-05;
- r187 UI-13, r200 UI-01;
- LOOK-phone-light. Its cause on R204 differed (a near-white current item on the phone bar), so it was fixed under F-08.

One failure was new in R204: r193 UI-04, the dark active Journal Entry tab at 2.06:1. It led to F-08.

## After F-08 (`results-r204c`)
- Suites 71-r193, 41-r166, 76-r198, 91-r203-ui and 61-r187 were rerun: 60 PASS, 2 FAIL. The two failures, DD-01 and r187 UI-13, also fail on R201.
- A contrast scan covered 21 screens in each of four looks: desktop and 390 px, light and dark (`contrast-scans/*4.txt`, `*3.txt`). It found no readable text below AA. What remains is screen-reader-only text and the orange required dot, a 3.0:1 glyph.

## Harness changes (tests only)
- `lib.mjs`: login sends `edition`; India suites failed without it.
- `41-r166` TB-01/02: the checks are now theme-independent.
- `71-r193` UI-04: the light header must be light, not exactly #fff, because the theme paper is #fffdfa.
- `91-r203-ui`: new audit suite; `90-r203-api`: server import permission and retry probes.

## Not tested
- IONOS/host acceptance.
- The ledger React "Import setup" handoff: reviewed in code only, because the UI was not reachable.
- Suites 26-r158 and 27-r159: never saved.
- The 5 MB client limit against the 2 MB server limit: known from code only.
