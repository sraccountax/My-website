# Tegh server code (P6)

`api/` and `config.example.php` are the server files of the tested package **R235b** (ZIP sha256 5ff71839…, 28 Dec 2026),
copied unchanged so that server changes can be reviewed, type-checked and unit-tested like the browser code.

- No secrets live here: the real `config.php` is created on the server from `config.example.php` at install and is never
  committed. `beta-gate-evidence/continuous-testing/tools/secret-scan.py` runs over the whole repository on every push.
- A package is still built from the previous package plus the changed files; from P6 on, a changed server file is changed
  here first and copied into the package, and the package step checks that every `api/` file equals this folder.
- `tegh-app/` in the repository root is an older copy (R201) and is not used for packages.
