# R214 — accounting review fixes 3, 4, 6, 7 and 8 (on R213)

Build 5990, schema 46. New tables and columns are created on first use, outside any transaction. Existing records are not changed.

## Finding 3 — prior years' profit and retained earnings
- The Balance Sheet splits profit at the start of the fiscal year that contains the report date. Earlier years' profit is added to Retained Earnings (3200, or the mapped retained earnings account). Only this fiscal year's profit is shown as "Current year earnings (start to end)".
- Nothing is posted: this is the usual "virtual close". Total equity, the trial balance and the ledger are unchanged.

## Finding 4 — customer and vendor balances on the other side
- A customer whose account is in credit (an advance or unused credit) is shown under liabilities as "Customer deposits and credit balances". Accounts Receivable is shown before those credits.
- A vendor whose account is in debit (a prepayment) is shown under assets as "Vendor prepayments and debit balances". Accounts Payable is shown before them.
- Amounts come from the receivable and payable subledgers at the report date. Nothing is posted.

## Finding 6 — inventory (optional per company)
- **Turning it on.** Owner or Admin: Advanced Accounting → Inventory → Settings. It needs the accrual basis. Accounts 1400 Inventory, 6000 Cost of Sales, 6010 Inventory Adjustments and Shrinkage, and 6020 Inventory Write-downs are created if missing, along with a "Main" location.
- **Cost method.**
  - Weighted average, FIFO or LIFO.
  - LIFO is only offered to a company reporting under US GAAP (ASC 330). IFRS (IAS 2), ASPE 3031 and Ind AS 2 prohibit it, and the server refuses LIFO for those companies.
  - US GAAP was added as a reporting framework.
  - The method can change only when no stock is on hand, with a recorded reason, because a change is a change in accounting policy.
- **Automatic movements.** These are made in the same transaction as the document.
  - **Vendor invoice:** a stocked line comes in at its home cost, including any non-recoverable tax. The cost moves from the line's account to Inventory.
  - **Customer invoice:** stock goes out and is posted as Dr Cost of Sales, Cr Inventory. If there isn't enough stock, the whole invoice is refused.
  - **Customer credit note** with item lines: the stock comes back at the cost it left at.
  - **Supplier credit or debit note** with item lines: the stock goes out at its receipt cost.
  - **Void:** an invoice or bill that moved stock can only be voided with a reversing entry on a date. The stock and its cost are reversed on that date.
  - **Invoice correction:** an invoice that moved stock cannot be corrected after issue. Void it on a date and issue a new invoice instead.
- **Stock keeper and accounting.**
  - New company role **Stock Keeper**. A stock keeper can track items, add locations, submit counts and transfer between locations. They see quantities only, and can't open invoices, reports or costs.
  - The Owner and Admins also see costs. They post count variances, adjustments (with reason codes) and write-downs to net realisable value, and run the check against the ledger.
  - Editors can do the stock keeper steps.
- **Reports** (screen, PDF, Excel, CSV):
  - **Inventory Valuation:** quantity, unit cost, carrying value, reorder flag and days since last sale. It includes the LIFO reserve for LIFO companies, and a check against the Inventory account.
  - **Inventory Movement History.**
  - **Cost of Goods Sold and Gross Margin.**
- Costing is per item for the whole company; locations hold quantities only. Costs follow the order in which transactions are recorded.

## Finding 7 — void with a reversing entry on a date
- Invoices and vendor invoices can be voided in two ways:
  - **Remove it from the reports**, for a document entered by mistake (unchanged);
  - **Reverse it on a date:** the original entry stays in its period and a reversing entry is posted on the chosen date. Reports for earlier dates do not change.
- The receivables and payables subledgers show the document until its void date, so ageing and subledger trial balances still agree with the ledger on every date.
- A document voided on a date cannot be restored; issue a new document instead.

## Finding 8 — fixed assets
- **Declining-balance depreciation** beside straight-line, at 100% to 300% of the straight-line rate (200% = double declining). It switches to straight-line when that is larger, so the asset reaches its residual value at the end of its life.
- **Impairment:** an asset is written down to its recoverable amount. The loss is debited to the chosen expense account and credited to accumulated depreciation, and the rest of the schedule is re-planned from the new carrying amount. Depreciation due up to the impairment date must be posted first.

## Technical
- `TeghPDO` (in bootstrap) runs registered checks just before a transaction commits. Inventory uses it, so a document and its stock are saved together or not at all.
- New files:
  - `api/financial_presentation_r214.php`
  - `api/fixed_assets_r214.php`
  - `api/inventory_r214.php`
  - `api/inventory_api_r214.php`
  - `api/inventory_reports_r214.php`
  - `assets/tegh-inventory-r214.js`

## Checks
- New suite `84-r214`. Results are in the R214 evidence folder.
- Everything was tested on the test server only. Nothing was run on IONOS.
