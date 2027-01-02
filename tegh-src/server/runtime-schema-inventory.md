# Database changes made outside the upgrade path (Q2 inventory, 28 Dec 2026)

These files create tables, add columns or add indexes from ordinary request code (an `ensure` or `*_schema_ready` function), instead of in a numbered step run under the upgrade lock. That pattern caused V-58 and V-59. Stage 4 moves each one into a numbered migration run through the existing ledger (`tegh_run_migration_step` in `migration_recovery_v5600.php`).

Count = schema-changing statements in the file. The `migration_*` files and `migrations.php` are the upgrade path and are not listed.

| Statements | File |
|---|---|
| 18 | `world_payroll_r220.php` |
| 10 | `client_view_r133.php` |
| 8 | `entitlements_v5610.php` |
| 8 | `documents_r151.php` |
| 7 | `guided_r163.php` |
| 5 | `mfa_r164.php` |
| 5 | `edition_in1.php` |
| 4 | `tax_codes_r137.php` |
| 4 | `invoice_intel_r170.php` |
| 3 | `site_settings_r174.php` |
| 3 | `india_payroll_in5.php` |
| 3 | `india_gst_returns_in4.php` |
| 3 | `fixed_assets_r214.php` |
| 3 | `currencies_r181.php` |
| 3 | `company_lifecycle_r159.php` |
| 2 | `regions_r141.php` |
| 2 | `privacy_operations.php` |
| 2 | `ledger_currency_r211.php` |
| 2 | `inventory_r214.php` |
| 2 | `intake_r152.php` |
| 2 | `india_masters_in2.php` |
| 2 | `india_gst_in3.php` |
| 1 | `voids.php` |
| 1 | `report_builder_r184.php` |
| 1 | `onboarding_r157.php` |
| 1 | `invoice_correction_r182.php` |
| 1 | `insights_r144.php` |
| 1 | `india_tds_in6.php` |
| 1 | `dashboard_mappings_r141.php` |
| 1 | `company_profile_r153.php` |
| 1 | `bootstrap.php` |
| 1 | `accounting_notes.php` |

## Stage 4 status (29 Dec 2026)
All of these, plus `tegh_r214_inv_schema` (inventory), `tegh_r216_schema` (orders) and the `journal_lines_txn_currency_idx` index that the first report added, are now recorded steps: 36 in all, in `api/migration_runtime_p6.php`.
- **When they run:** at first install (`auth/setup`, right after `schema.sql`; a failing step is recorded and the install still finishes), and in the protected upgrade (`startup/migrate`: Platform Owner, backup confirmed, upgrade lock, maintenance mode).
- **Ledger:** each runs once and is recorded in `database_migration_events`. A step's id carries a hash of its function's source, so a changed function runs again in a later release.
- **First-use calls:** they stay as a fallback. Once the steps have run, they find everything in place and change nothing.
- **Status:** `startup/status` reports `runtimeSchemaPending`.
- **Guard:** `tests/runtime-schema-registry.test.php` fails CI if a new set-up function is not registered.
