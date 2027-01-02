# R213 — one document model for sales and purchases (on R212)

Build 5990, schema 46. No schema change, no data migration, no accounting record is written by this release.

## What changed

### One document reader
- `api/trade_documents_r213.php` is the single reader for invoices, vendor bills, customer credit and debit notes, and supplier credit and debit notes. Every document has a **direction** (sale or purchase) and an **effect** on the party balance (raises or lowers it).
- The Customer and Vendor Invoice & Note Registers now read through it (`tegh_r213_side_rows`). The register code that was duplicated per side is in one place; their rows and totals are unchanged.
- The stored tables (`invoices`, `bills`, `accounting_notes` and their line tables) are unchanged. Nothing is moved or deleted.

### New: Sales & Purchase Document Register
- Reports → Receivables → **Sales & Purchase Document Register**: both sides in one list, grouped into Sales and Purchases with separate totals (sales and purchases are never added together). Credit notes are negative. PDF, Excel and CSV come from the same server report (`document-register`).
- **Check postings** compares every posted document with its ledger entry: the receivable (sales) or payable (purchases) control account must move by exactly the document total. Drafts, awaiting-approval and void documents, opening balances, and customer debit notes carried by their own invoice are counted separately. Anything else is listed for review.
- Row actions open each document's own view (invoice, vendor invoice, note).

### New API (read only)
- `GET documents/trade` — list (direction, status, from/to, partyId, q).
- `GET documents/trade/{id}` — one document of any kind: header, lines in one shape, the posted journal lines with transaction currency, and the posting check.
- `GET documents/trade/check` — the posting check for a period.

### Report Builder
- New source **Sales and purchase documents** (both directions, one row per document).
- Fix (from R212): a subtotal or grand total that would add own-currency amounts of different currencies (for example USD and CAD) is now left blank. Home-currency amounts still add up.

### Dark mode fix
- Invoice, vendor invoice and note views kept white panels in dark mode, so their text was nearly invisible. The panels now follow the theme.

### Marketing pages
- All application screenshots were captured again from this build (synthetic sample company, light and dark, desktop and phone). Image cache keys moved to `?v=r213`.

## Not in R213 (still planned)
- One editor for every document kind. Invoices, bills and notes still open their own forms.
- One approval path for both sides. Vendor bills keep their submit/approve steps; customer invoices have none.
- One import for both sides.

These change how documents are entered and posted, so they are kept for a separate, tested release.

## Checks
- New suite `83-r213`: 7 of 7 pass (list, document view, posting check including a broken link on a synthetic company, registers unchanged, combined register, Report Builder source and currency subtotal, access, screen).
- `82-r212` and `58-r184` were run again and pass.
- Full gate: see the R213 evidence folder.
- All of this is on the test server. Nothing was run on IONOS.
