# Round r246a: R246 (V-82 to V-86 crawl warnings)

Tested on the local test servers (gate and gate2). This is not IONOS. It ran from 03:59 IST to about 05:35 IST on 30 Dec 2026, on package bafc8c10.

| Check | r245a | r246a |
|---|---|---|
| Gate 1 results | 1,414 PASS / 0 FAIL / 14 INFO | 1,414 PASS / 0 FAIL / 14 INFO |
| byArea (92 suites) | (baseline) | identical |
| Path/header checks | 45 PASS | 45 PASS |
| UI runs | 20, 0 issues | 20, 0 issues |
| V58 | 80/0 | 80/0 |
| Server errors in crawls | 0 | 0 |
| Screens crawled | 2,458 | 2,458 |
| Crawl findings | 97 | 4 |
| New finding kinds | n/a | none |
| Controls counted | 116,954 | 116,267 |
| Runtime steps (both DBs) | 37/37 | 37/37 |
| Clock pin | DB 2026-10-01 | DB 2026-10-01 |

Gone: all 44 misaligned-field warnings but one, all 17 oversized checkboxes, all 3 Canadian-wording warnings, the "mode not applied" crawler error and 29 of the 32 empty-card warnings. V-83, V-84 and V-86 are closed.

Left (4), each a defect that is now fixed in source for R247:

- V-87 (rest of V-82): Expense Vouchers at 768 px. The "Book an imported bank transaction" box still sat beside Vendor. At that width an older rule sets one explicit grid column, so "span the whole row" only covered the first column.
- V-88 (rest of V-85): Tax Code Report with no codes (UK and India, 3 setups). The empty state was centred, but the card stayed 1,168 px wide with a selection toolbar that had nothing to select.

The drop in controls counted is the Tax Code Report toolbar (removed when there are no codes) and the hidden Accounting Basis select, which is no longer a tab stop.
