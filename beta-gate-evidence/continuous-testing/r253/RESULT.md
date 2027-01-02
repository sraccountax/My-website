# R253 (Stage A, L5 sheets): round r253a, 1 Jan 2027

- Package: Tegh-test-r253.zip (test package, never shipped), sha256 66a10f50519bc794fc3ffad65c49bcd0bdac9499dbc202f71e5c0b5913a9a54c,
  token 5990-r253-l5. Source: commit 3dab992 (L5 rounds 1 to 3: 977 of 1,137 override units folded).
- Run: 19:35 to 21:12 IST on both servers (round-both.sh).

## Results
- Gate: 1,397 PASS, 14 INFO, **3 FAIL** (`gate1-r253a/summary.json`). Tail: 45 path/header PASS, 20 UI runs with 0 issues,
  0 swipe traps.
- Gate2 crawl: 0 server errors after seeding and during crawls; V58 80/80 (`gate2-r253a/round.log`).

## The 3 FAILs
| Check | What failed | Cause | Fix |
|---|---|---|---|
| R182 BK-05 | With the Upload Statement preview open, the page behind still scrolled (`overflow-y: auto`, should be `hidden`). | **Real regression from L5.** The lock rule (`body:has(.tegh-import-verification-scrim) .r22-primary-scroll`) was folded into tegh-stack, where `.r22-task-grid .r23-scroll.r22-primary-scroll` (tegh-activity-r22) is more specific. The fold probe never opens the preview, so it could not see this. | See "L5 correction" below. |
| R153 MC-05 | Audit History "This year" showed no rows from either company. | **Test fault, year boundary.** This test's browser did not follow the pinned gate clock. On 1 Jan 2027 (Toronto) "this year" is 2027, while the books are pinned to 2026-10-01. R252 ran while Toronto was still on 31 Dec. | The browser clock now follows `GATE_CLOCK_SHIFT_SECONDS`, as in `e2e/base.mjs` (`tools/22-r153.mjs`). |
| R193 UI-03 | General Ledger Detail, fiscal year to date, on the large company was not refused (period 2027-01-01 to 2027-01-01, 14 rows). | Same test fault: fiscal year to date computed on the real date. | Same fix (`tools/71-r193.mjs`). |

## L5 correction
The probe proves a fold only in the states the crawl reaches. Hover, focus, open menus, modals, scrims, drawers, checked
inputs and `:has()` states are not reached. So every folded unit whose selectors depend on such a state went back into
`tegh-overrides.stack` (170 units). So did every later folded unit that sets a shared property on a shared class, followed
to closure (392 in all; `stageA/a4/tools/restore-state.js`, `interact.js`).
- The rule sets of every sheet are unchanged; only layer placement moves. The overrides keep their R252 order.
- 585 units stay folded (51%), 552 stay in the overrides layer. There are still 21 `!important` flags.
- Unit tests pass and the typecheck shows 0 errors. Round r253b re-runs the whole gate and crawl on the corrected sheets.

# Round r253b (corrected L5 sheets), 1 Jan 2027
- Package: Tegh-test-r253b.zip (test package, never shipped), sha256 808308fe7e122d245ac4efe6f971cfb38783fe8c602e9254021fac88587f326d,
  token 5990-r253b-l5. Source: commit e1450b5.
- Run: 21:18 to 22:59 IST on both servers.
- Gate: **1,413 PASS, 14 INFO, 0 FAIL**. Every area has the same counts as R252 (`gate1-r253b/summary.json`). BK-05, MC-05
  and UI-03 pass. Tail: 20 UI runs with 0 issues, 0 swipe traps.
- Gate2 crawl: 0 server errors after seeding and during crawls; V58 80/80 (`gate2-r253b/round.log`).
- Q7 screenshots, R253b installed against the R252 sheets (22:59 to 23:31 IST): 280 of 280 identical (light 1440, dark
  1440, light 390, 768 and 1920). Q8 axe: 0 rules violated, light and dark, for both (`q78-r253b/`).
- Owed L3 check, Site & Release Settings and Account & Access at 390 and 1440 px (`cards/`, `stageA/a4/tools/cards.mjs`):
  no sideways scroll, no clipped card, no page errors. **One defect, V-93:** on a phone, the Site & Release cards stayed two
  to a row (168 px each, "Production" broken across lines). It was already there before L3: the inline `grid-column:span 6`
  had no phone rule, and only Account & Access had one. The L3 phone rule for `--srp-col` cards (`.r174-panel ...`) was
  less specific than the width rule, so it never applied.
  **Fix:** `tegh-r157.css` now has a phone rule of equal specificity placed after the width rule, so every `--srp-col`
  card is full width below 760 px. Re-checked with the fixed sheet: all cards are 1/-1 at 347 px at 390, and 1440 is
  unchanged (`cards/cards-after.json`, screenshots before and after). It ships with the next test package.
