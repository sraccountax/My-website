# Round r247a: R247 (V-87, V-88)

Tested on the local test servers (gate and gate2). This is not IONOS. It ran from 05:39 IST to about 07:10 IST on 30 Dec 2026, on package 6782487d.

| Check | r246a | r247a |
|---|---|---|
| Gate 1 results | 1,414 PASS / 0 FAIL / 14 INFO | 1,414 PASS / 0 FAIL / 14 INFO |
| byArea (92 suites) | (baseline) | identical |
| Path/header checks | 45 PASS | 45 PASS |
| UI runs | 20, 0 issues | 20, 0 issues |
| V58 | 80/0 | 80/0 |
| Server errors in crawls | 0 | 0 |
| Screens crawled | 2,458 | 2,458 |
| Crawl findings | 4 | 0 |
| Controls counted | 116,267 | 116,122 (Tax Code Report toolbar hidden when a company has no codes) |
| Runtime steps (both DBs) | 37/37 | 37/37 |
| Clock pin | DB 2026-10-01 | DB 2026-10-01 |

V-87 and V-88 are closed. The crawl reports no warnings for the first time since the layout checks were added. That closes all of V-82 to V-88.
