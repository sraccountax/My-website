# P3 plan: shared screen building blocks, typed checks, feature switches, speed budgets

Written 27 Dec 2026 (IST) while R231 was under test. Same rules as P0–P2: **moves, not rewrites**; bug fixes in their own
releases; every step proven by a byte-identical build (pure moves) or by side-by-side tests (changed code); full gate +
gate2 round before a package is called ready; packages are shipped only when the owner asks.

## Where the code is now (tegh-src/portal, measured)
- 381 source files in 19 area folders; the biggest areas are core (622 KB), banking (275 KB), settings (268 KB) and reports (187 KB).
- 115 screens (`showPage`), each building its own HTML: 552 `innerHTML=` writes, 97 forms, 152 tables, 37 dialogs.
- 50 add-on scripts in `assets/` change screens after they are drawn (for example `tegh-activity-r22.js`). V-68 came from two of them racing each other.

## What P3 does
1. **Building blocks (`portal/ui/`)**: one small, tested function each for the pieces every screen repeats: field (label,
   required dot, help, error), form grid, filter bar (From / To / Quick Period), data table (header, sort, empty state, totals),
   dialog, page notice. They produce exactly the markup the screens produce today, so switching a screen to them changes nothing on
   screen (checked with the Q7 screenshot comparison, which must stay 100 % identical).
2. **Absorb the post-draw fixes for these pieces**: where an add-on script rewrites a form, filter bar or table after drawing
   (required dots, inline From / To, column widths), the building block draws it right the first time; the add-on rule is then
   switched off for screens that use the block. This removes the class of race behind V-68.
3. **Q4 typed checks**: JSDoc types on the building blocks, the country packs and the money helpers, checked with the TypeScript
   compiler in `checkJs` mode (no build change, no TypeScript in the product). Run in GitHub Actions with the unit tests.
4. **Q6 feature switches**: a tiny switch list (`portal/core/featureSwitches`) read from the release settings the app already has;
   a screen moved to the building blocks can be switched back to its old drawing for one company or everywhere without a new
   package. Each switch has an owner, a default and a removal date.
5. **Q9 speed budgets**: per screen, time to usable (no busy marker) measured alone on gate2 at 1440 px and 390 px; budget =
   today's time + 25 %, at least 1.5 s; the browser file size (2.25 MB) may not grow by more than 2 % in P3. Reported every round;
   a screen over budget is a defect.

## Order and proof
| Step | Content | Proof |
|---|---|---|
| P3.0 | Speed baseline (Q9) and typed-check setup (Q4) with 0 errors on the files typed so far | baseline file committed; CI green |
| P3.1 | `ui/` blocks written to reproduce today's markup; unit tests compare block output with the markup of 10 real screens | unit tests 100 % equal |
| P3.2 | Filter bars first (From / To / Quick Period on ~20 report and register screens), behind a feature switch | Q7 screenshots identical; suites equal; switch off = old drawing |
| P3.3 | Forms (field + grid), area by area: payroll, banking, sales, purchases, settings | same |
| P3.4 | Tables and dialogs | same |
| P3.5 | The add-on rules replaced by the blocks are switched off for those screens; crawl must show no new findings | gate2 round clean, 2458 screens |
| P3.6 | P3 package: full gate + gate2 round, Q7 vs R231, Q8 axe 0, Q9 within budget | as every milestone |

Out of scope for P3: moving areas (P4–P5), the server (P6), deleting old add-on scripts (P7).

## Timetable
P3.0–P3.2 on 28 Dec, P3.3–P3.6 on 29 Dec, keeping the P2–P6 target of 30–31 Dec. Each step is pushed with its tests; nothing is
installed on the test servers while a round runs.
