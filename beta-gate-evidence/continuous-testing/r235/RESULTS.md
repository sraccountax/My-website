# R235 (R234 + P3 shared screen parts): test results

ZIP d1f5fc5f (scratchpad/r235), browser file built from tegh-src at faf0472, server patch p3/q6-site-settings.patch.

## Round r235a
- Gate (first server, clock pinned to 2026-10-01): 1400 PASS, 0 FAIL, 14 INFO; per suite equal to r234b (118 suites); no ENOTFOUND. `gate1-r235a/`
- Gate2: 0 server errors after seeding and during crawls, v58 80/80 201, 2458 screens = r234a; findings 100 vs 102 (two load notes on Collections gone, none new). `gate2-r235a/`
