# R239 (on R238): Stage 4 architecture, no bug fixes

Schema stays 46. No accounting data changes. Server files: `api/auth.php`, `api/index.php`, `api/migration_recovery_v5600.php`, `api/migration_schema46_notes_r67.php` and the new `api/migration_runtime_p6.php`. Browser file: `assets/tegh-portal-v5990.js`. The release token is now 5990-r239-stage4.

## Add-on schema changes become recorded upgrade steps
- **What changed:** 36 add-on table and column set-ups now run at first install and in the protected database upgrade. Until now they ran on their first use in an ordinary request.
  - Each step runs once and is recorded in the migration ledger.
  - The upgrade is the existing one: Platform Owner, backup confirmed, upgrade lock.
  - The first-use set-up stays as a fallback, so an install where the upgrade has not been run behaves as before.
- **Startup status:** it reports `runtimeSchemaPending`. Its warning code is unchanged.

## The screenBlocks switch is removed
- **What changed:** every screen draws the shared screen parts. That was already the "Everyone" setting in use.
  - The Shared screen parts card in Site & Release Settings is gone, and the India edition card takes the full row.
  - A saved screenBlocks value on the server is ignored.

## Deploying over an existing install
After uploading, the Platform Owner runs the database upgrade once. Until then the app works as before.
