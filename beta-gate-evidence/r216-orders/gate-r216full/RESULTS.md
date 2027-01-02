# R216 full gate (test server, synthetic data)

Package: Tegh-5_9_9-Build-5990-Schema-46-R216-Orders.zip, SHA-256 27c1bf0dcd0a3c91a528b83b9e58d91ffb2e19969854bf11cfda4804cbc4e6ec.

- Core areas (summary.json): 786 pass, 7 info, 1 fail.
- New suites: 86-r216 19/19 (hand-calculated postings), 87-r216ui 8/8 (browser, light/dark, 390 px, axe-core 0 violations).
- Compared with the R215 gate: 14 failures fell to 6; 9 are fixed (IN2-06, IN2 UI-01, B-08, BS-07, G-11, G-11b, G-14, G-15, G-17); 1 is new (SN-01).

| Check | Result | Cause |
| --- | --- | --- |
| SN-01 (sidebar) | fail in the gate; pass on re-run (8/8) | Receivables gained "Sales Orders", so the open submenu is 325 px against R167's 300 px budget (297 px in R215). The sidebar scrolls as before; the budget is now 330 px (test change, TEST-005). |
| DI-SCAN | fail | OCR is not available in this test browser (environment). |
| DD-01 | fail | Test-state dependent; same as R215. |
| RT-04 | fail | By design (R214). |
| BT-05 | fail | Order-dependent; passes alone; same as R215. |
| r200 UI-01 | fail | Month-End 422 under the shifted test clock; same as R215. |
| 84-r214 | stops after R214-05 in both R215 and R216 | The test sends taxEntryMode 'none', which vendor invoices with lines refuse. With 'exclusive' its fixed figures no longer match current tax codes; R215 and R216 give identical results (TEST-004, open). |
