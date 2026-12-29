# Round r245a: R245 (V-81 Collections paging)

Tested on the local test servers (gate and gate2). This is not IONOS. It ran from 23:15 IST on 29 Dec to about 00:55 IST on 30 Dec 2026.

| Check | r244a | r245a |
|---|---|---|
| Gate 1 results | 1,414 PASS / 0 FAIL / 14 INFO | 1,414 PASS / 0 FAIL / 14 INFO |
| byArea (92 suites) | (baseline) | identical |
| Path/header checks | 45 PASS | 45 PASS |
| UI runs | 20, 0 issues | 20, 0 issues |
| V58 | 80/0 | 80/0 |
| Server errors in crawls | 0 | 0 |
| Screens crawled | 2,458 | 2,458 |
| Crawl findings | 99 | 97 |
| Slowest Collections screen | 9,556 ms | 3,963 ms |
| Controls counted | 123,982 | 116,954 (Collections now renders 50 rows at a time) |
| Runtime steps (both DBs) | 37/37 | 37/37 |
| Clock pin | DB 2026-10-01 | DB 2026-10-01 |

V-81 is closed. The two slow-screen findings for Collections are gone, and the crawl findings are back to 97, the r243a count. The drop in controls counted is the per-row actions on overdue invoices that are no longer rendered until "Show 50 more" is clicked.
