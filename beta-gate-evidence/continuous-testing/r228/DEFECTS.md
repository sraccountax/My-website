# R228 defects

| ID | Where | Expected | Actual | Cause | Fix | Evidence | Status |
|---|---|---|---|---|---|---|---|
| V-58 | Any request that sets up a missing column, on a new or just-upgraded database (seen on credit notes) | Two requests that arrive together both succeed | One failed with 500 `Unknown column 'tax_code_id'` (also `apply_gst`, `foreign_tax_cents`). No accounting change was made. | Schema set-up runs inside requests. Both found the column missing and both added it. The second got "duplicate column" (1060), which skipped the rest of its set-up, and it wrote before the other request had finished adding columns. | `schema_add_column` / `schema_add_index` treat 1060/1061 as done when the column or index now exists. The 16 direct `ADD COLUMN` statements now use the helper. | `tools/v58-repro.mjs` on gate2: R227 5 of 40 concurrent credit notes failed with a 500; R228 0 of 80. Found when the Limits seed (parallel requests) ran on the newly installed gate2. | FIXED in R228 |

## How it was found
- The first seed of the Limits company on the second test server (gate2) failed at its first credit note.
- On the first server, the seed had always run after the full gate, so the column already existed.
- The gate suites create notes one at a time, so they never exercised two first requests at once.
- The gate2 round now seeds a newly installed database every time, so this class of problem is covered from R228 on.
