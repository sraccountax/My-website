# Forward plan (agreed 28 Dec 2026, Delhi time)

The owner approved this plan on 28 Dec 2026. All times are IST.

## Approach: implement first, test continuously, one sign-off round
- Pieces are built one after another, with no waiting for full test rounds between them.
- Each piece is its own commit. After each one: rebuild, unit tests and the GitHub checks. Pure file moves also get a byte-identical build check.
- Migrations: a fresh install and upgrades from older schema versions are tested as soon as they are written, because they touch stored data.
- The six-hourly rounds keep running in the background on the newest verified build. New code goes onto a server only between rounds, never during one.
- A defect found by any check is fixed before work continues, and the fix ships in its own release.
- One full sign-off round at the end: both servers, the crawl, and the Q7 screenshot, Q8 accessibility and Q9 speed checks.

## Schedule
| When (IST) | Work |
|---|---|
| 29 Dec | P4–P7 reduced (about 8.5 h) |
| 30 Dec | Stage 4 (about 10 h) |
| 31 Dec | Stage 5 (about 11 h) |
| 1 Jan, morning | Final sign-off round |

Each new defect adds about half a day.

## Contents
- **P4/P5:** move the remaining area files out of `core/`. Proof: a byte-identical build.
- **P6 reduced:**
  - Unit tests for posting (debits equal credits, locked periods refuse entries) and for payroll (gross to net, deductions, employer contributions).
  - Sort the 52 level-1 PHPStan findings into real or false, and fix the small real ones.
  - A migration runner that records which steps have run. The current install and upgrade code is left unchanged.
- **P7 reduced:** delete the old add-on scripts that nothing uses. The `screenBlocks` switch and the old code paths stay.
- **Stage 4:**
  - Rewrite the 46 schema steps as numbered migrations. Test a fresh install and upgrades from 4–5 older versions (oldest, several in the middle, latest).
  - Raise the PHPStan level. Fix the real findings; list the low-risk rest.
  - Remove the `screenBlocks` switch and rewire the scripts that are still in use.
- **Stage 5:**
  - Q3: an incident log with email alerts (no outside service).
  - Q11: random bulk-transaction tests with invariant checks (debits equal credits, company isolation).
  - Q10: a secret check of history and tooling. Existing secrets are not rotated.
  - Tax rates that take effect on a future date.
  - The demo dashboard in the viewer's country.

## Naming note (added 28 Dec, 23:10 IST)
- In the R227 architecture plan, P4 is the add-on merge, P5 the design system, P6 server modules with a job queue, and P7 reporting summaries.
- The schedule above used P4–P7 for different work, so three original phases were missing from it. The owner approved adding them as their own stages after the sign-off round, without changing the four days above.

## Stages after the sign-off round (owner approved 28 Dec)
Each stage is implemented, gets quick checks after each piece, and ends with its own full round.

| When (IST) | Stage | Work | Proof |
|---|---|---|---|
| 1 Jan afternoon – 4 Jan | **A: Design system** (original P5) | Tokens, base styles and components. Module styles move next to their modules. The 31 stacked style files are retired one at a time. | `!important` count falls from 6,904 to under 200 (print and accessibility only). Q7 screenshots: no unexplained differences in light and dark, phone, tablet and wide. Q8: 0 accessibility violations. |
| 4 – 6 Jan | **B: Server modules and job queue** (original P6) | Group the PHP by area under one route map and split the largest files. A job queue runs imports, bank matching, backfills and recalculations, with progress shown on screen. | Requests stay under 2 s while a large import runs. Gate and crawl show no change otherwise. **V-89 (owner chose Stage B, 31 Dec):** a company with about 43,000 invoices (228,000 lines) opens its workspace without running out of memory; invoice lines load on demand. |
| 6 – 8 Jan | **C: Reporting summaries** (original P7, optional) | Monthly account balances kept current as entries post. The trial balance, ledgers and statements use them for large companies. | The volume company's reports answer in under 1 s and match the recomputed figures exactly. |

Each new defect adds about half a day. After Stage C: speed work on the six slow screens (Stage C may already cover some), the remaining dialog checks, and IONOS staging once access exists.

## Afterwards
- Continuous six-hourly rounds; each defect gets its own fix release.
- Speed work on six slow screens: Collections, Day Book, Reconcile Account, Customer Ledgers, Customer Invoice & Note Register, and Payments.
- Browser checks of the remaining dialogs, using synthetic data that opens them.
- **Q5 IONOS staging:** waits for the owner's STAGING_* access. Read-only checks come first, then synthetic companies only. Results are reported as "checked on IONOS staging".
- **Public-release blockers:**
  - Staging acceptance.
  - Real statement files and a backup restore.
  - The owner's wording and legal sign-off.
  - Screen-reader and real-iPhone checks.
  - A published list of known limitations.
  - Separate authorization for production.

## Accepted trade-offs
- Upgrades are tested from a sample of older schema versions, not all 46.
- The switch is removed without a week of clean rounds first, so a problem found later is fixed by a new release, not by turning the switch off.
- A screen-level problem can surface up to about 6 hours after it is introduced.

## Unchanged rules
- Synthetic data only.
- Nothing is shipped unless the owner asks.
- No release goes out with an open defect.
- No production changes.

## Progress (29 Dec, IST)
- **P4 step 3** (b04d402): 34 more files moved out of `core/`, which now holds 45 files. The build equals R237 apart from the token.
- **P6 reduced:**
  - Posting and payroll unit tests (871cccb). Each was checked against deliberately broken copies of the code, and each bug was caught.
  - PHPStan triage (5fc092a): 0 real defects, 1 dead read, 51 false positives or harmless items.
  - Migration runner: the server already has one (the `database_migration_events` ledger, since schema 39), so no second runner was built. It is now tested on a throwaway database in CI (e1eb6d8).
  - `runtime-schema-inventory.md` lists the 32 files Stage 4 moves into numbered migrations.
- **P7 reduced:**
  - Every add-on script is still loaded by the gate, so none could be deleted.
  - Tracing the assets found **V-76**, a real defect: a Scotiabank PDF upload started an R211 copy of the app. It is fixed in R238.
  - The R211 main module was the one truly unused file once the fix was in, so it is removed.
  - New check `tools/asset-imports-check.py` runs on every package. It flags R237 and passes R238.
- **R238** (V-76 only, ZIP dd3ea8f1): round r238a started 23:52 IST, 28 Dec.
