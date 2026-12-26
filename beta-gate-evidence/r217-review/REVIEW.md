# Review of the R217 package (ChatGPT audit fixes) — test server, synthetic data

Package: Tegh-5_9_9-Build-5990-Schema-46-R217-Audit-Fixes.zip, SHA-256 c768f152e9fdb5a03e8e4b0e36457d678d99e188fa78f9ce86652efd672c9c22.

## What was run (the package's own notes say PHP, the database and a browser were not run)
| Check | Result |
| --- | --- |
| File manifest | 499 entries match |
| PHP lint (php 8.3, every .php file) | 0 errors |
| JavaScript syntax (changed files) | pass |
| 86-r216 order accounting suite (hand-calculated postings) | 19/19 |
| 87-r216ui browser suite (light/dark, 390 px, axe-core) | 8/8 (one earlier run caught a toast mid-fade; contrast passes once settled) |
| 88-r217-backup: portable backup round trip of a company with orders, FIFO layers, an order-invoice void and a delivery reversal | 8/8: trial balance, stock and layers, order quantities, links and sequences equal the source; no dangling references; a new order and receipt post afterwards; the backup restores twice |
| 89-r217-race: two sessions invoice the same remaining quantity at once | 5/5 runs: one 201, one 409; order and GDNI correct |
| Full gate r217full (it ran on the test server at the same time as the checks above) | core 786 pass / 7 info / 1 fail; the same 5 failures as R216 (DI-SCAN, DD-01, RT-04, BT-05, r200 UI-01); SN-01 passes with the R216 sidebar budget |
| Final ledger checks on the order test company | debits = credits; order check and inventory check clean |

## Code review of the changes
- Correct and needed:
  - R217-04 pooled-clearing reversal guard. A real R216 defect: reversing one receipt after a partial bill could leave a negative GRNI balance.
  - R217-09 backup coverage. Order and inventory tables (and the R214 impairment and dated-void records) were missing from portable backups.
  - R217-01 lock before checking quantities.
  - R217-02 and R217-06 refusing edits, corrections and legacy voids that would bypass the order step.
  - R217-05 cash-basis issue path.
- Stricter than before (by design; worth knowing):
  - order-linked drafts cannot be edited (void and recreate);
  - a receipt or delivery cannot be reversed while any part of its line is invoiced;
  - an invoice cannot be dated before the latest receipt or delivery on the line;
  - sales-order invoices always use the order price;
  - R216 drafts made from orders must be recreated before issue.
- Minor:
  - `release/` ships two dev test scripts in the web root. They are blocked by `release/.htaccess` (Require all denied), but they don't belong in a deployment package.
  - The model and mock tests in `release/` are not evidence of runtime behaviour.

No new defect was found in R217.
