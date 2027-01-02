# R210 full gate (local HTTPS test host, synthetic data)

- Package `Tegh-5_9_9-Build-5990-Schema-46-R210-Country.zip`, SHA-256 `4f64982fc3e7c5694a5bfe8dbb2a8d55249e20dedb1150202171eae4bdb9f91c`.
- Clean install from the ZIP onto a fresh database: FILE-MANIFEST verified (484 entries), every install check passed.
- The run was interrupted by a container restart after the India suites and resumed from the next suite. The tail finished: e2e, journeys, matrix, trap scan and upgrade.

## Failures that also fail on R209 (environment or known)
BS-07, BS-09, W8-01, W13-01..03, W14-01, G-16b, IN2-06, IN2 UI-01, PW-01, WR-09, DI-SCAN, B-08, TB-01, DD-01, RT-04, RT-13, BT-05, r187 UI-13, r200 UI-01. r200 UI-01 is Month-End's 422: the test host's clock is set back to October.

## Failures caused by R210's intended changes; tests updated and re-run (`tests/r210-sel4.log`)
- **BM-01:** it expected a USD-ledger company to be refused. Now a US company keeps USD books, and the test checks that a Canadian company is still refused.
- **r157 ON-06..13, r194 UI-01..03:** a new person now answers "Where is the business?" first. The tests choose the country. All pass.
- **r192 UI-01/03, r193 UI-02, r195 UI-01/02:** they chose "India" on the sign-in screen, which no longer has that choice. All pass.
- **r175 MK-05:** the capture URL now carries the `?v=r210` cache key. It passes. MK-04 failed once on the re-run because one image hadn't loaded yet, and passed on the next run.
- **R210-07:** rates by date is now an opt-in, so the test turns it on first. All 10 R210 checks pass.

Not tested: the IONOS host.
