# R228 (on R227): concurrent first requests and schema set-up (V-58)

## Fault
- **Symptom:** the first requests on a new or just-upgraded database could fail with "The server could not complete this request" when two arrived together. Seen on credit notes: `Unknown column 'tax_code_id'`, `'apply_gst'` and `'foreign_tax_cents'`. No accounting change was made by a failed request.
- **Cause:** schema set-up runs inside ordinary requests. Two requests could both find a column missing and both add it. The second got "duplicate column" (MariaDB 1060), which skipped the rest of its set-up. It then wrote to columns that the other request had not added yet.
- **Reproduced on the test server:** 8 credit notes sent at once on a fresh table failed 5 times in 40 on R227. On R228 they failed 0 times in 80.

## Change (server only)
- `schema_add_column` and `schema_add_index` (`api/migrations.php`) treat "duplicate column" (1060) and "duplicate index name" (1061) as done, when the column or index now exists. Any other error is still raised.
- The 16 places that added a column directly now use `schema_add_column`. Files: `bootstrap.php`, `client_view_r133.php`, `company_lifecycle_r159.php`, `currencies_r181.php`, `edition_in1.php`, `fixed_assets_r214.php`, `ledger_currency_r211.php`, `migration_schema42_v5900.php`, `regions_r141.php`, `tax_codes_r137.php`.
  - The two India-profile columns that were added in one statement are now added one at a time.
- The versioned schema migrations already run under the database upgrade lock and are unchanged.

## Not changed
- Schema stays 46. No data change, and no change to accounting behaviour or to any screen.
- Only the release token changes in the browser files.
