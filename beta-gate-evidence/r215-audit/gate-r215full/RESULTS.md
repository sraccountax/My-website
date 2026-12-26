# R215 full gate (test server, synthetic data)

Package: Tegh-5_9_9-Build-5990-Schema-46-R215-Audit.zip (gate run on SHA-256 7c6f7aa8…91f0; the delivered zip 29ad5752…54cc differs only in R215-CHANGES.md, which gained deployment steps).
Core areas (summary.json): 779 pass, 7 info, 8 fail. Fourteen failures from the R214 gate are now fixed: BS-09, W8-01, W13-01..03, W14-01, G-16b, PW-01, WR-09, TB-01, RT-13, UI-13 and R198 UI-02/UI-03.

| Check | Status in full run | Re-run alone | Cause |
| --- | --- | --- | --- |
| G-11, G-11b, G-14, G-15, G-17 (guided) | fail | pass (23/23, also after the volume suite) | G-11: the list redraw after the void closed the Actions menu the test had opened; the other four followed from it (TEST-002). |
| BS-07 | fail | pass | The test read the version out of HTML; it now strips tags first. |
| B-08 (volume) | fail | pass: Match and Post shows 3,000 entries in 2.45 s | The gate ran an outdated copy (t/vol/vol-ui.mjs) that waited for the removed review queue's "matching" text. |
| BT-05 | fail | pass | Order-dependent. |
| DI-SCAN | fail | fail | OCR is not available in this test browser (environment). |
| DD-01 | fail | — | Test-state dependent (duplicate detection data from earlier suites). |
| RT-04 | fail | — | By design (documented in R214). |
| r200 UI-01 | fail | fail | Month-End returns 422 under the shifted test clock. |
| IN2-06, IN2 UI-01 | fail | pass (11/11 after test fix) | The test predated IN-7a, which saves the company GSTIN as the first GST registration (TEST-003). |

No failure is in an R215 change.
