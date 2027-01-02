# Stage 4, part 1: add-on schema changes become recorded upgrade steps (29 Dec 2026, IST)

## What changed (server only, not shipped)
- New `api/migration_runtime_p6.php` holds 36 steps:
  - the 33 add-on set-up functions found by the scan;
  - inventory (`tegh_r214_inv_schema`) and orders (`tegh_r216_schema`), which the first scan missed because their SQL sits in an array;
  - the `journal_lines_txn_currency_idx` index, which the first report added to the largest table in the middle of a request.
- The steps run:
  - at first install (`auth/setup`, after `schema.sql`, tolerant of a single failing step);
  - in the protected upgrade (`startup/migrate`: Platform Owner, backup confirmed, upgrade lock, maintenance mode).
- They are recorded in the existing `database_migration_events` ledger. Each id carries a hash of the function's source.
- `tegh_migration_checksum` has a fixed entry for these ids.
- `startup/status` reports `runtimeSchemaPending` without changing its warning code. The sign-in code treats `schema_upgrade_pending` as "upgrade the schema version", so that code is left alone.
- The first-use calls stay as a fallback, so nothing changes for an install that has not run the upgrade.

## Checked (synthetic data, upgrade test site gate.test:8443, database `tegh_upg`)
- **Fresh install with the candidate:**
  - 36 of 36 steps completed.
  - The structure equals the R238 database on gate2 after a full round, where every add-on had created its tables. 224 tables against 205 used, and no column or index is missing.
  - The only differences are the wider values of `companies.reporting_framework` (`us_gaap`) and `fixed_assets.method` (`declining_balance`). In R238 those are added only when someone first saves them; gate2 had never done so.
- **Upgrades from R118 (git 44cab22), R201, R213, R222, R229 and R238** (`tools/s4-upgrade.sh`): install the old release, seed it, record the trial balance, copy the candidate over, run `startup/migrate` as the Platform Owner, then run the post-upgrade checks (`12-upg-verify.mjs`). For every starting release:
  - `startup/migrate` returned 200 and all 36 runtime steps completed;
  - `startup/status` showed not degraded, no warning, and `runtimeSchemaPending` 0;
  - the structure equals a fresh candidate install (0 missing columns, 0 missing indexes);
  - the ledger was unchanged (UP-04) and all journals balance (UP-09).
- **The two failing checks:**
  - From R118, all 13 checks pass.
  - From R201 onward, UP-05 ("company stays on legacy tax rules") and UP-07 (settles a $1,000 invoice with a payment sized for the R118 tax rules) fail.
  - Control: R238 upgraded to R238 itself gives the same two failures without the candidate. Companies created since R137 start on tax codes, so these two checks only apply to an R118 starting point.
- **Unit tests:**
  - `tests/runtime-schema-registry.test.php` (37 checks). Removing one registry entry makes it fail.
  - All server tests pass, and PHPStan level 1 with the baseline shows no errors.

## Not done yet in Stage 4
- Removing the first-use fallback.
- Raising the PHPStan level (2–3 triaged, 4 pending).
- Removing the `screenBlocks` switch.
- A full round on a package that contains this change.
