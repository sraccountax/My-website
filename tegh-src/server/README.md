# Tegh server code (P6)

`api/` and `config.example.php` are the server files of the tested package **R235b** (ZIP sha256 5ff71839…, 28 Dec 2026),
copied unchanged so that server changes can be reviewed, type-checked and unit-tested like the browser code.

- No secrets live here: the real `config.php` is created on the server from `config.example.php` at install and is never
  committed. `beta-gate-evidence/continuous-testing/tools/secret-scan.py` runs over the whole repository on every push.
- A package is still built from the previous package plus the changed files; from P6 on, a changed server file is changed
  here first and copied into the package, and the package step checks that every `api/` file equals this folder.
- `tegh-app/` in the repository root is an older copy (R201) and is not used for packages.

## Unit tests (`tests/`, run on every push)
- `load.php` loads named functions from an `api/` file without running the server.
- `fx-convert`, `tax-components` and `tax-code-compute`: exact currency conversion and tax splits (V-74, V-75). Each has a Python script that checks random cases with exact integer arithmetic.
- `posting.test.php`: runs the real `add_journal_entry` and `assert_period_open` against an in-memory SQLite database with synthetic companies. It covers:
  - balance and line-shape rules;
  - accounts of another company, inactive accounts and the protected 9999 account;
  - locked periods, both ends inclusive, and the legacy close-through date;
  - invoice line references and large amounts;
  - 2,000 random entries, each also tried one cent off, after which the company ledger must sum to zero;
  - fiscal year start.
- `payroll.test.php`: worldwide gross-to-net (`world_payroll_r220.php`). It covers:
  - regular pay for every frequency and basis;
  - fixed, percentage and employer lines, and overrides;
  - chained and circular bases, and input limits;
  - the pay-period rules;
  - 3,000 random pay structures, which must give net = gross − deductions with each percentage line rounded from its base.
- Each new test was checked against copies of the code with a deliberate bug: no balance check, inactive accounts allowed, the wrong lock boundary, wrong rounding, employer contributions taken out of net, the wrong weekly period. Each bug was caught.
- `migration-runner.test.php` tests the existing migration ledger and step runner (`migration_recovery_v5600.php`, in use since schema 39) on a throwaway MariaDB or MySQL database that it creates and drops. It covers:
  - each step runs once and the next run only verifies it;
  - a step whose check fails, or that throws, is recorded as failed and runs again next time;
  - a database changed by hand after a step is refused;
  - a step whose definition changed in a later release is refused, through its checksum;
  - the ledger only grows.
  It needs `TEGH_TEST_MYSQL_DSN`; CI starts the MySQL that comes with the runner.
- `runtime-schema-inventory.md` lists the 32 add-on files that still change the database structure during ordinary requests. Stage 4 moves them into numbered migrations.
- `runtime-schema-registry.test.php` checks that every function outside the migration files that creates or alters a table, and takes no arguments, is a recorded step in `api/migration_runtime_p6.php` (Stage 4).
