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
