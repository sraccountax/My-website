# R215 full-application audit — progress (survives context resets)

Base: R214 (5990-r214-review). Work copy: scratchpad/r215/work (git, base commit "R214 base").
Test server: /srv/gate (synthetic data only). Register: REGISTER.md. Coverage: COVERAGE.md.

## Batches
- [x] B1 baseline: route map (151 routes), 120 PHP files / 59k lines, 51 JS (5.3 MB), 31 CSS (2.4 MB); perf baseline perf-r214-baseline.json; test baseline = r214full gate (known failures only).
- [x] B2 security (SEC-001..004)
- [x] B3 accounting integrity (ACC-001, ACC-002, AUD-001)
- [x] B4 database (PERF-001..004)
- [x] B5 performance (perf2 baseline vs after)
- [x] B6 UI/UX and accessibility (UI-001..005)
- [x] B7 functional gaps and baseline failures (AUD-002..008, FUNC-001)
- [x] Package, full gate, release notes (gate-r215full/RESULTS.md; B-08 was an outdated test copy, passes at 2.45 s)
