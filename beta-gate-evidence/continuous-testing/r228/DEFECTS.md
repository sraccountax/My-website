# R228 defects

| ID | Where | Expected | Actual | Cause | Fix | Evidence | Status |
|---|---|---|---|---|---|---|---|
| V-58 | Any request that sets up a missing column, on a new or just-upgraded database (seen on credit notes) | Two requests that arrive together both succeed | One failed with 500 `Unknown column 'tax_code_id'` (also `apply_gst`, `foreign_tax_cents`). No accounting change was made. | Schema set-up runs inside requests. Both found the column missing and both added it. The second got "duplicate column" (1060), which skipped the rest of its set-up, and it wrote before the other request had finished adding columns. | `schema_add_column` / `schema_add_index` treat 1060/1061 as done when the column or index now exists. The 16 direct `ADD COLUMN` statements now use the helper. | `tools/v58-repro.mjs` on gate2: R227 5 of 40 concurrent credit notes failed with a 500; R228 0 of 80. Found when the Limits seed (parallel requests) ran on the newly installed gate2. | FIXED in R228 |
| V-59 | My account › User Management › Change role to Stock keeper, the first time on a database without that role (new install, or upgraded from before R214) | The role changes and the screen confirms it | Server error 500 ("There is no active transaction"), although the role was saved | The role column is widened with `ALTER TABLE` inside the member-change transaction. MariaDB commits the transaction at that statement, so the final commit failed. The invitation path already avoided this; the member path did not. | The column is widened before the transaction starts. `tegh_r214_role_enum` never runs inside a transaction. | Found by the gate2 crawl (stock-keeper configuration) on a newly installed database. `tools/v59-repro.mjs` on the first test server, with the role column narrowed to its pre-R214 values: 500 without the fix (role saved anyway), 200 with it (3 of 3). | FIXED in R228 |

## How it was found
- The first seed of the Limits company on the second test server (gate2) failed at its first credit note.
- On the first server, the seed had always run after the full gate, so the column already existed.
- The gate suites create notes one at a time, so they never exercised two first requests at once.
- The gate2 round now seeds a newly installed database every time, so this class of problem is covered from R228 on.

## Test defects
| ID | What happened | Fix |
|---|---|---|
| G-18 | The crawler gave the editor the stock-keeper role with a direct SQL insert. On a newly installed database the role column does not have that value yet, so the insert was refused. | The owner now assigns the role through the app (Change role), as a person would. Doing it that way exposed V-59. |
| G-19 | Both test servers share one PHP and one MariaDB, so they share the pinned clock. The R228b gate re-pinned it at its start, putting it behind the audit entries gate2 had written. gate2 then had 8 "Audit clock moved backwards" refusals (the same mechanism as G-14). | The gate2 round was stopped and restarted on a new database. From the next round on, the clock is pinned once at the start of a combined round while both servers are idle. The gate then runs without re-pinning (pending: `gate-run.sh` is edited once its current run ends). |
