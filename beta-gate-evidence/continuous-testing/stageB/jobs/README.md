# Stage B: requests stay fast while a large import runs (V-96, V-97)

All measurements are on the gate2 test server (`https://gate.test:8445`, database `tegh_gate2`), not on IONOS. Every
test company here is new and synthetic; no existing company was imported into.

## What was wrong

Each company has one write lock, the voucher-sequence row, which keeps its audit trail and voucher numbers in strict
order. A Data Import commit took that lock at its start and held it for its whole transaction.

- **2,000 one-line invoices** (the largest invoice file: 2,000 rows) took 20.7 s to commit.
- **While it ran,** new-customer saves in the same company waited about 8 s, and 2 of 3 failed with a server error
  (database lock wait timeout, which the app sets to 8 s). This is **V-96**.
- **Not affected:** reads in the same company, and every request in other companies (all under 2 s).

Found while measuring, **V-97**: a Chart of Accounts and Opening Balances file with more than 499 balance rows
validated as ready and then failed at commit with "A journal entry must contain between 2 and 500 lines".

## The fix (`tegh-src/server/api/data_imports.php`, `tegh-src/portal/banking/0141-retainImportFile.js`)

- **Batches.** Imports of more than 100 records of customers, vendors, products and services, employees, chart of
  accounts, customer invoices and vendor invoices commit in batches of 100. Each batch is its own transaction, so the
  company lock is free between batches. The server answers 202 with `done` and `total` until the last batch, which
  answers 201 with the same body as before.
- **Same records.** The first batch freezes the checked records on the import preview row; later batches never
  recheck (records from earlier batches would otherwise read as duplicates). Order, numbering and the final result
  are the same as the single-step import.
- **Unchanged.** Imports of 100 records or fewer, and the types that post one journal entry (opening balances, the
  combined chart of accounts and opening balances, opening customer invoices and vendor bills), still commit in one
  transaction. The opening documents of an invoice file post their one journal in the first batch. 2,000 opening
  documents commit in 1.0 s.
- **Progress on screen.** The import dialog's button shows "Importing 400 of 2,000…". If a batch fails, the user can
  continue or stop. Stop keeps the batches already committed and closes the import.
- **Part-way imports.** `GET data-imports/in-progress` lists the user's part-way imports. The Data Import screen shows
  each with Continue Import and Stop Here. Cancel is refused part-way (`import_in_progress`).
- **Audit.** Each batch but the last writes `data_import.batch_committed` (done, total). Stop writes
  `data_import.stopped`. `data_import.completed` records the number of batches.
- **V-97.** Validation refuses an opening-balance file with more than 499 balance rows. The message tells the user to
  split the file into files of up to 499 balances. The commit gives the same message for a selection that is too
  large. The journal and its 500-line limit are unchanged.

## Results (2 Jan 2027, candidate server file on gate2; the round r254c file was put back afterwards)

| 2,000 one-line invoices | Before | Batched |
|---|---|---|
| Import time | 20.7 s, 1 request | 23.4 s, 20 requests |
| Same company, new customer | max 8.0 s, 2 of 3 failed | max 0.73 s, 20 of 20 saved |
| Same company, reads | under 0.1 s | under 0.4 s |
| Other company, all requests | max 1.2 s | max 1.2 s |

- **Same data.** The two imports produced identical invoices (count, totals, tax, balances, number, amount and status
  fingerprint), the same 2,000 lines, 2,000 vouchers with no serial gaps, and unbroken audit hash chains (recomputed
  entry by entry: 0 broken links in 2,066 and 2,105 entries).
- **Edge cases** (`tools/import-batches.mjs`, `evidence/batches.json`): 9 of 9 pass. They cover a small import in one
  step, two continue requests at once after every batch (each customer once), a replay after completion refused,
  listed in progress, cancel refused part-way, stop keeps 2 whole batches, a stopped import closed, 250 accounts in 3
  batches, and a user who is not a member of the company refused.
- **V-97:** 1,000 and 500 balance rows are refused at validation with the split message; 499 rows import in 0.84 s.
- **Browser** (`tools/import-ui.mjs`, `evidence/ui-import`, candidate portal build served in place of the installed
  script):
  - A 350-customer file took 4 commit requests (202, 202, 202, 201) in 1.1 s. The button showed "Importing 100 of
    350…", then 200 and 300, then the Import Completed toast.
  - A part-way import (100 of 250) was shown on the Data Import screen. Continue finished it (250 customers).
  - No page errors and no server errors.
- **Repository checks:** the portal builds, the JS tests, typecheck, `php -l`, server tests and PHPStan all pass.

## Round r255a proof (2 Jan, 14:18 to 15:51 IST, gate2 test server)

The package with both fixes (`Tegh-test-r255a.zip`, sha256 `39524fcc…8da6`, not shipped) was installed by the normal
round. The installed `data_imports.php` is byte-identical to the repository, and the installed portal contains the
batched commit.

- **Full round:** gate 1,413 PASS, 14 INFO, 0 FAIL, with results by area identical to r254c. The crawl found 0 issues
  on 16 setups, with 0 server errors (`../../r255/gate1-r255a`, `../../r255/gate2-r255a`).
- **2,000 invoices, installed package** (`evidence/latency-r255a-2000.json`): 20 commit requests in 23.5 s, all 2,000
  imported. During the import, same-company new customers saved in max 1.03 s (20 of 20), same-company reads stayed
  under 0.35 s, and other-company requests under 0.73 s. No request took over 2 s and none failed. Totals 22,826,000
  and tax 2,626,000 cents are the same as the single-step import. The audit chain has 0 broken links in 2,105
  entries.
- **Edge cases** (`evidence/batches-r255a.json`): B1 to B9 all pass. The audit chain of that company has 0 broken
  links in 1,731 entries.
- **Browser, installed portal, no substitute build** (`evidence/ui-import-r255a`): commit statuses 202, 202, 202, 201
  in 1.5 s. The button showed "Importing 100/200/300 of 350…", then Import Completed. The part-way notice (100 of
  250) appeared, and Continue finished it. No page errors and no server errors.

V-97 was not re-run on the installed package; the installed server file is byte-identical to the one it was checked with.

These results come from the gate2 test server only. They are not a check of the IONOS deployment.

## Other long writes (2 Jan, 15:55 to 16:35 IST, gate2 test server)

`tools/lock-probe.mjs` runs one large write at its limit on a new synthetic company. Meanwhile it times customers,
trial balance, new-customer and new-journal requests in that company and in another one.

| Write at its limit | Before | After V-98 fix |
|---|---|---|
| Bank statement approval, 5,000 rows | 32.6 s; same-company saves waited 8 s, 3 of 5 failed | 7.3 s; same-company saves max 0.30 s, none failed |
| Bulk journals, 250 journals of 20 lines | 2.5 s; one same-company save 2.4 s | 2.0 s; one same-company save 1.6 s |
| Bank posting, 100 rows per request (5 requests) | not measured before | about 2 s each; same-company saves max 0.63 s |
| 2,000 one-line invoices (batched import) | 23.5 s (r255a) | 17.8 s; same-company saves max 0.80 s |

**V-98, the cause.** The profile (MariaDB query log, every statement) showed two problems:
- Every voucher reservation re-read the highest existing number with a scan of the company's vouchers of that type.
  Across 5,000 rows that added up to 17.6 s, and it grows with every row.
- The statement registered each voucher inside its one long transaction. So the company sequence lock, which every
  save in the company waits on, was held from the first row until the commit.

**V-98, the fix.**
- `platform_reserve_voucher` runs the repair reads once per request. It skips them when the sequence row still holds
  the value this request wrote; a rollback or another writer changes the value, and the reads run again. It can also
  reserve a block of numbers.
- The statement approval writes its bank rows first, then numbers all its vouchers at the end in one block with
  multi-row inserts (`voucher_register_saved_many`). The numbers and their order are the same as before.

**Same data.**
- Vouchers before and after the fix are identical: BT-001 to BT-5000 with serials 1 to 5,000 and the same dates,
  amounts, descriptions and statement order (fingerprint `6f427cd0…`).
- With 19 journals saved during the approval, all 5,019 numbers are unique and gap-free.
- The 2,000-invoice import gives the same invoices (totals 22,826,000, tax 2,626,000) and identical vouchers
  (fingerprint `bfd81a00…`).
- Audit chains have 0 broken links. B1 to B9 pass again on the fix.

**Checks.** `php -l`, the server tests and PHPStan pass.

**Evidence** (in `evidence/`):
- Before: `lock-statement.json`, `lock-journals.json`.
- After: `lock-statement-fixed.json`, `lock-statement-fixed2.json` (with journals), `lock-journals-fixed.json`,
  `lock-post-fixed.json`, `latency-v98-2000.json`, `batches-v98.json`.

The other bulk actions are capped lower: bank posting at 100 rows, reconciliation matching at 40 groups and bulk
journals at 5,000 lines. Each finished in about 2 s or less.

### Round r255b proof (2 Jan, 16:05 to 17:38 IST, gate and gate2)

Package `Tegh-test-r255b.zip` (sha256 `7955f5f5…dcbda4e`, not shipped). The installed `platform.php`,
`operations.php` and `data_imports.php` are byte-identical to the repository. Round: gate 1,413 PASS / 14 INFO /
0 FAIL (by area identical to r255a); crawl 0 findings on 16 setups; 0 server errors.

Reruns on the installed package (other company = the round's Canada company):

| Check | Result |
|---|---|
| 5,000-row statement approval | 7.4 s; same-company saves max 38 ms, none failed; 5,018 vouchers gap-free |
| 250 journals (5,000 lines) | 2.1 s; 258 vouchers gap-free; one same-company save waited 1.8 s (under 2 s), none failed |
| 2,000-invoice import, 1 line | 15.4 s in 20 batches; same-company new customer max 0.69 s; nothing over 2 s |
| Import totals | 2,000 invoices, 22,826,000 total, 2,626,000 tax (same as before) |
| Batch edge cases B1 to B9 | all pass |
| Audit chains | 0 broken (2,100, 40 and 269 entries) |

Evidence: `evidence/lock-statement-r255b.json`, `lock-journals-r255b.json`, `latency-r255b-2000.json`,
`batches-r255b.json`. V-98 is closed on gate2.

## Tools

- `tools/import-latency.mjs <invoices> <other company> <out.json> [lines per invoice] [invoice date]` creates a
  company and imports invoices. Meanwhile it times customers, trial balance, dashboard and new-customer requests in
  that company and in another one. A date before 2026-01-01 imports opening documents.
- `tools/import-batches.mjs <out.json>` runs the batch edge cases above.
- `tools/lock-probe.mjs <journals|statement|post> <other company> <out.json>` times requests during one large write.
- `tools/import-ui.mjs <company> <out dir>` runs the browser check (set `JS_DIR` to serve a candidate portal build).

Run all three from `/srv/gate/t/limits` (they import `../lib.mjs`) with the gate2 environment loaded.
