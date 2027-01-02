# R228 (on R227): three faults (V-58, V-59, V-60)

V-58 and V-59 appear on a newly installed database, or one upgraded from an older release. Both were found by the new second test server, which installs a fresh database every round. V-60 is a start-up timing fault on slow devices, found by the full gate.

# V-58: concurrent first requests and schema set-up

## Fault
- **Symptom:** the first requests on a new or just-upgraded database could fail with "The server could not complete this request" when two arrived together. Seen on credit notes: `Unknown column 'tax_code_id'`, `'apply_gst'` and `'foreign_tax_cents'`. No accounting change was made by a failed request.
- **Cause:** schema set-up runs inside ordinary requests. Two requests could both find a column missing and both add it. The second got "duplicate column" (MariaDB 1060), which skipped the rest of its set-up. It then wrote to columns that the other request had not added yet.
- **Reproduced on the test server:** 8 credit notes sent at once on a fresh table failed 5 times in 40 on R227. On R228 they failed 0 times in 80.

## Change (server only)
- `schema_add_column` and `schema_add_index` (`api/migrations.php`) treat "duplicate column" (1060) and "duplicate index name" (1061) as done, when the column or index now exists. Any other error is still raised.
- The 16 places that added a column directly now use `schema_add_column`. Files: `bootstrap.php`, `client_view_r133.php`, `company_lifecycle_r159.php`, `currencies_r181.php`, `edition_in1.php`, `fixed_assets_r214.php`, `ledger_currency_r211.php`, `migration_schema42_v5900.php`, `regions_r141.php`, `tax_codes_r137.php`.
  - The two India-profile columns that were added in one statement are now added one at a time.
- The versioned schema migrations already run under the database upgrade lock and are unchanged.

# V-59: first stock-keeper role change

## Fault
- **Symptom:** in User Management, changing a member's role to Stock keeper for the first time on a database without that role showed a server error. The role was saved anyway.
- **Cause:** the role column is widened inside the member-change transaction. MariaDB commits a transaction when a column changes, so the final commit failed ("There is no active transaction").
- **Reproduced on the test server:** with the role column narrowed to its pre-R214 values, the change returned 500 on R228 without this fix and 200 with it (3 of 3).

## Change (server only)
- `api/platform.php`: the column is widened before the transaction starts.
- `api/inventory_r214.php`: `tegh_r214_role_enum` never changes the column inside a transaction.

# V-60: a screen opened during start-up was replaced by the Dashboard

## Fault
- **Symptom:** on a slow device, a screen opened right after sign-in (seen with Banking > Upload Statement) could be replaced by the Dashboard about a second later. The person had to open the screen again. Nothing was saved or lost.
- **Cause:** three start-up steps open the home screen after waiting for something: the sign-in details, the onboarding state, and the screen named in the address (220 ms timer). None of them checked whether the person had opened another screen while they waited.
- **Reproduced on the test server:** Upload Statement opened straight after the app loads, browser slowed six times. R228 without this fix: replaced 5 times in 12 (and 5 in 16 with only the sign-in wait fixed). With the fix: 0 in 24. At normal speed: 0 in 12 before and after.

## Change (browser only, `assets/tegh-portal-v5990.js`)
- `showPage` counts the screens shown and remembers when a screen other than home was shown (`homeOpenedAway`).
- `openDashboard` (sign-in wait and onboarding wait), `openGuidedBookkeeping` (onboarding wait) and the first-route restore skip the home screen when another screen was opened while they waited. When nothing else was opened, start-up is unchanged.

## Not changed
- Schema stays 46. No data change and no change to accounting behaviour.
- Apart from V-60, only the release token changes in the browser files.
