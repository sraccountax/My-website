# Round 22 inventory crawl on R227 (P1), 26 Dec 2026 IST

**Result: PASSED.**
- **Scope:** 16 of 16 configurations (merge `executed 15/15`), on the exact R227 ZIP (sha256 1b597eca…), deployed on the gate test server only.
- **Data:** synthetic only (Limits L1, India, India edition and UK companies, re-seeded after the gate reset).
- **Menus:** identical to round 21 in all 16 configurations.
- **Findings:** no new app findings.

## Totals

| | Round 21 (R225) | Round 22 (R227) |
|---|---|---|
| Screens reached | 131 | 130 |
| Controls | 12,188 | 11,590 |
| Static screens | 106 | 105 |
| Static menu items | 127 | 136 |
| Findings, all configurations | 126 | 107 |

## Why the numbers differ (each traced)
- **One fewer screen (`route: india-payroll`).**
  - This is R226 fix V-49, not P1.
  - R226 split the India Payroll page into one page per menu item (`india-payroll-runs`, `-structures`, `-registers`). The old single page key no longer exists.
  - R226 and R227 give the same 105 static screens.
- **598 fewer controls.** Per screen in the owner configuration, all of it is data:
  - Account & Access lists fewer companies after the gate reset (−525).
  - Tegh Intelligence lists 114 insights instead of 150 (−72).
  - Requested Downloads holds different download records (+9).
  - The other screens differ only in record ids and numbers from the re-seeded data. The same kinds and counts of controls appear.
- **Static menu items 127 → 136.**
  - The old scanner read only the `const menus={…}` literal. It missed 9 items added with `.push()` (Month-End Close, Client Viewing Links, Requested Downloads, Notifications, Connections, Dashboard & Reconciliation, Keyboard Shortcuts, Onboarding, Take the Tegh Tour).
  - The fixed scanner reads the P1 registry and counts all 136.
  - The live menus are unchanged.
- **Fewer findings.**
  - The ones that disappeared are the round 21 defects fixed in R226 (V-46 to V-54).
  - The ones that remain are those already reviewed as not defects in `r226/DEFECTS.md`.

## Test defects found and fixed in this crawl

| ID | What happened | Cause | Fix | Evidence |
|---|---|---|---|---|
| G-14 | The first owner configuration had 20 API errors in its first minute ("Audit clock moved backwards"), on dashboard exports and Upload Statement. | I re-pinned the test clock between seeding and the crawl. The pin resets the server to 1 Oct 12:00, which was behind the audit entries the seed had just written. The app's audit-chain guard rejected those writes, which is correct behaviour. | `clock-pin.sh` now keeps the current shift when a new pin would fall behind the newest audit entry. `gate-run.sh`, which resets the database right after pinning, passes `PIN_ALLOW_BACK=1`. The owner configuration was rerun on the same state. | `g14-first-owner-run/` (first run and its error log). The rerun had 0 API errors and is in `findings/`. |
| G-15 | "TDS"/"HST" wording alert on Account & Access in every configuration. | The words are part of synthetic company names ("IN6 TDS…", "R215 Stock HST…"), which are user data. The alarm was already reviewed in round 21 as not a defect. | The crawler passes company names to the wording check, which ignores them. | `g15-check/`: the stock-keeper configuration rerun has 3 findings, all reviewed in round 21; the country-wording alarm is gone. |
| G-16 | Static inventory counted 0 menu items on R227. | P1 replaced the menus literal with `teghMenuRegistry`. The registry's own `build()` contains `const menus={}`, which the scanner took for the literal. | The scanner matches only a literal with module names and otherwise reads `teghMenuRegistry.add` blocks in `build()` order. | R226 gives 127 items with the old scanner. R227 gives 136 with the fixed one: the same 127 plus the 9 `.push()` items above. |

## Not covered
- The IONOS host.
- The browser steps of R158/R159.
- The full 720-combination matrix: 16 configurations were crawled.
