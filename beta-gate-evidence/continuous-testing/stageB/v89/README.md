# Stage B, V-89 and V-94: a company with 42,900 invoices

Everything here ran on **gate2**, the test server (https://gate.test:8445, database `tegh_gate2`), on 1–2 Jan 2027 (IST).
None of it ran on the IONOS deployment. The data is synthetic.

## Test company

The test company is "Volume V89 Ltd" on gate2. Two scripts in `tools/` build it:

- `v89-company.mjs` creates the company.
- `v89-clone.sh <company> 39` copies the customers of the seeded "Limits L1" company once. It then copies L1's invoices, invoice lines and invoice journals 39 times, with new ids and numbers ending in `-k`.

Result: 42,900 invoices and 230,529 lines. Journals balance: debits minus credits = 0.

Each gate2 round resets its database, so rerun both scripts after a round.

## What failed (before)

Every request below is on the 42,900-invoice company, with the R253b server files.

| Request | Result |
|---|---|
| `/api/workspace` (opening the company) | 500. Memory exhausted at 256 MB, first while reading every invoice line (`accounting.php:469`). With lines removed, it then failed decoding every invoice snapshot (`invoicing.php:124`). |
| `financial-analysis/dashboard` (home screen) | 500. Memory exhausted at 128 MB in `financial_canonical`, which builds a sorted copy of every forecast event to hash it. |
| The same dashboard with 256 MB | 413, "This complete report exceeds 25,000 rows". |
| Balance sheet | 500. Memory exhausted. |

The balance sheet failure and the 413 have the same cause. The balance sheet's customer-credit and vendor-debit reclassification (R214) reads the whole AR and AP subledger. That read goes through the 25,000-row report guard. `fail()` ends the request, so the `try/catch` around the read never sees it.

## Changes

### V-89: invoice lines load on demand

- **Workspace:** the workspace no longer carries invoice lines (`accounting.php`).
  - Each distinct invoice snapshot is decoded once.
  - Rows are fetched in a stream.
  - The invoice query uses `STRAIGHT_JOIN`. On this company it took 2.2 s without it and 0.6 s with it. EXPLAIN shows small companies still use `invoices_company_status_idx`.
- **New route:** `GET invoices/lines?ids=a,b,…` (`handle_invoice_lines`).
  - It needs `invoices.view` in the company and queries only that company.
  - It takes at most 200 ids, each up to 64 characters of `A-Za-z0-9_-`. Anything else is refused with 422.
- **Portal:** `teghInvoiceLines` and `teghInvoiceLinesLater` in `portal/core/0043-api.js` fetch lines in batches of 100.
  - These are the only two places that read invoice lines from the workspace: the customer credit/debit note editor and the notes page (`portal/ledger/0247-accountingNotePdf.js`).
  - Invoice editing already loads its own detail.
  - Bills keep their lines in the workspace.

### V-94: dashboard and balance sheet

- **Hash:** `financial_hash` now streams the same canonical JSON into SHA-256 instead of building it in memory.
  - `tegh-src/server/tests/v94-financial-hash.test.php` checks 5,001 random structures. This includes integer-keyed arrays that become lists after `ksort`. The digests are identical.
- **Reclassification:** it reads the subledgers through `tegh_report_internal_totals_5980`.
  - That read skips the 25,000-row guard. The guard exists so no person receives a truncated report, and this caller only adds up every row; it never returns the rows.
  - Reports that people receive keep the guard.
- **Memory:** `tegh_large_read_memory()` (in `bootstrap.php`) raises the limit to 256 MB for the dashboard and the reclassification. It never lowers a higher limit. The workspace has raised memory this way since R193.
- **Dashboard order:** the dashboard builds the balance sheet before the forecast, inside the same consistent-snapshot transaction. The balance sheet's roughly 140 MB of subledger working memory is freed before the forecast events are held. Peak went from 233 MB to 212 MB.
- **Bill order:** workspace bills now also sort by number and id (`books.php`). Bills entered in the same second came back in a different order from one request to the next. This bug predates the change; the equivalence check below found it.

## Proof

### Equivalence with R253b

`tools/v94-same.mjs` saved normalized outputs of these routes:

- workspace
- dashboard
- balance sheet at 2026-10-01
- balance sheet at 2025-12-31
- profit and loss
- trial balance

It ran on 4 companies (Limits L1, Gate Test ON Corp, an India edition company and a UK company) with the new server files and with the R253b files. The only fields dropped were `generatedAt` and, for the workspace, invoice `lines`.

- **Result:** 23 of 24 identical. The 24th was the bill ordering described above; after sorting bills by id it was identical too.
- **After the bill fix:** two runs of the new files gave 6 of 6 identical outputs.

Files: `evidence/same-old-r253b.json` and `evidence/same-new.json`.

### The large company now works

| Request | Before | Now |
|---|---|---|
| `/api/workspace` | 500 | 200, 40.8 MB, about 6 s, peak about 84 MB |
| `invoices/lines?ids=` with 100 invoices | (new) | 200, 455 ms, 305 lines |
| Dashboard | 500 / 413 | 200, about 12 s, peak 212 MB |
| Balance sheet | 500 | 200, about 5 s |
| Profit and loss | | 200, 1.4 s |
| Trial balance | | 200, 3.0 s |

### Browser run

`tools/v89-ui.mjs` used the portal built from this tree, served to the browser in place of the installed script. The gate2 server files were not swapped for it. Evidence is in `evidence/ui-v89` and `evidence/ui-l1`.

- **Steps:** sign in, open the company, open the Invoice Register, then start a credit note against an invoice.
- **Check:** "Return items from INV-2100-9" added the invoice's lines, loaded on demand: 3 and 2 available, total $4,289.68, equal to the open balance.
- **Errors:** none on the page and no server errors.
- **Timings:**

  | Company | Open | Return button ready |
  |---|---|---|
  | 42,900 invoices | 8.7 s | 12.2 s |
  | Limits L1 | 3.5 s | 2.6 s |

### Checks

- Portal build and `node --check`
- Every `tegh-src/tests/*.test.mjs`
- Typecheck: 0 errors
- `php -l`
- PHPStan 1.12.7 with the CI configuration: no errors
- Every `tegh-src/server/tests/*.test.php`

### Second step: one journal scan (2 Jan, about 00:40 IST)

The workspace scanned the company's journal lines twice: once for account balances and again for the ledger's posted debit and credit totals. Inside the request the second scan took 1.9 s. One aggregate now returns all four sums. The totals add up every account group, so lines on any account still count, exactly as before.

- Workspace: 6.1 s to 5.1 s.
- `tools/v94-same.mjs` on 5 companies (the four above plus the 42,900-invoice company), before and after: 30 of 30 outputs identical.

### Where the time is now (42,900 invoices)

The response is 40.8 MB, 913 bytes per invoice. Template snapshots are already sent once and referenced by id; the largest field left is the customer snapshot at 171 bytes. The rest is the database reads, mapping each row, and encoding and sending 40 MB. As long as the workspace carries every invoice, this company cannot open in under 2 s. Getting there needs the server to send invoices a page at a time, which changes every invoice list and every report computed in the browser. That is the owner's decision.

## Not done yet

- **Speed.** The Stage B target is under 2 s per request. On 42,900 invoices:
  - the workspace takes about 5.1 s (6.1 s before the single scan);
  - the dashboard takes about 12 s;
  - the balance sheet takes about 5 s.

  Measured costs inside the workspace: account balances about 0.95 s, invoice mapping about 1.85 s, ledger totals and the reduces about 1.8 s, ledger lines about 0.35 s.

  V-89 stays open until the company opens within the budget or the owner accepts a documented budget for companies of this size.
- **Memory headroom.** Dashboard peak reduced from 169 MB to 113 MB (CLI) on 2 Jan with identical output on 188 companies (see `r254/RESULT.md`, `tools/mem/`). Round r254c confirmed it on the installed code: dashboard 112.5 MB and 9.2 s, balance sheet 3.9 s, browser open 5.6 s.
- **Full round.** None of this is in a full test round yet. The next package (in /srv only, not shipped) carries V-89, V-93 and V-94.

## Documented limit (owner decision, 2 Jan 2027, 06:50 IST)

The owner chose to keep the 12 Jan sign-off and not build server-side invoice paging. V-89 is closed with this limit:

- **Tested and supported:** up to about 43,000 invoices and 230,000 invoice lines in one company.
- **At that size** (round r254c, gate2 test server, not IONOS): the company opens in about 6 s in the browser, the
  dashboard takes about 9 s, the balance sheet about 4 s, and the trial balance and profit and loss under 2 s. Peak
  memory is 112.5 MB of the 256 MB limit. Smaller companies are not affected (Limits L1 opens in 1.7 s).
- **Not tested:** larger companies. Opening time grows with the number of invoices, because the workspace still
  sends every invoice header (about 41 MB at 43,000 invoices).
- **If a customer goes past the limit:** server-side invoice paging (3–5 days of work) is the planned fix; it is not
  in this release.
