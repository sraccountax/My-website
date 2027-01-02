# Final sign-off (29 Dec 2026, IST), build R241 (token 5990-r241-v77, ZIP sha256 dff4812a…)

Moved forward from 1 Jan morning under the owner's pace rule (Stages 4 and 5 finished two days early). All checks are on the
local test servers, not on IONOS staging.

## 1. Full round on the final build: round r241a, 10:22–11:56 IST
1,414 PASS / 0 FAIL / 14 INFO, identical to R240 in all 92 suites; crawl 2,458 screens, 0 server errors, 0 new findings;
37 runtime schema steps in both databases. Details: `../r241/RESULT.md`. R241 is the newest build, so this round counts as the
sign-off round and was not repeated.

## 2. Q8 accessibility (axe-core, WCAG 2.0/2.1 A and AA), gate2, 12:00–12:20 IST
| Setup | Screens | Rules violated |
|---|---|---|
| Canada light 1440 | 56 | 0 |
| Canada dark 1440 | 56 | 0 |
| Canada light 390 | 56 | 0 |
| UK light 1440 | 56 | 0 |
| India light 1440 | 56 | 0 |
| India edition light 1440 | 57 | 0 |
`q8-axe/`. Menu screens as first opened; dialogs and filled-in forms are not in this check (they are in the crawl and the
workflow suites).

## 3. Q9 speed against the R232 baseline (budget max(1.5 s, baseline × 1.25)), gate2 alone
| Set | Median | Over budget |
|---|---|---|
| Canada stress company 1440 | 1,072 ms (slowest Receivables › Payments) | 0 |
| Canada 390, 3 runs | — | 1: Advanced accounting › Collections 3,700 ms > 3,408 ms (runs 2,168 / 3,760 / 3,700) |
| Canada 390, 5 runs (re-measure) | — | 0: Collections 2,353 ms (runs 3,407 / 2,353 / 2,389 / 2,198 / 2,305) |
| India edition 1440 | 415 ms | 0 |
The baseline for Collections also had one slow run (2,528 / 4,190 / 2,726). Its first open after the login is the slow one;
the median of 5 is within budget. Collections stays on the speed-work list (with Day Book, Reconcile Account, Customer Ledgers,
Customer Invoice & Note Register and Payments). `q9-speed/`.

## 4. Q7 screenshots: R235 front end vs R241 front end, same data, gate2, 12:20–12:45 IST
R235 is the last build with a Q7 comparison. app.html, .htaccess and the whole assets folder of R235 were put on gate2 (server
code stayed R241), every menu screen was shot, then the R241 files were put back and checked (`restored`). The access log
shows the R235 files (`?v=5990-r235-p3`) were the ones served.
| Set | Screens | Identical |
|---|---|---|
| Canada light 1440 | 56 | 56 |
| Canada dark 1440 | 56 | 56 |
| Canada light 390 | 56 | 56 |
| UK light 1440 | 56 | 56 |
| India edition light 1440 | 57 | 57 |
| India light 1440 | 56 | 56 |
Stage 4 (the screenBlocks switch removed and scripts rewired) and Stage 5 changed nothing on any menu screen as first opened.
The V-77 change does not show here because the India company's only amount of a lakh or more (₹2,50,800.00) is on the
demo dashboard, not on a menu screen; V-77 was checked in the browser and by its tests (`../r241/DEFECTS.md`). `q7/`.

## Verdict
R241 signed off on the local test servers. No open defects. Next: Stage A (design system).
Still outside this sign-off (public-release blockers): IONOS staging acceptance, real statement files and a backup restore in
staging, owner wording/legal sign-off, screen-reader and real-iPhone checks, published known limitations.
