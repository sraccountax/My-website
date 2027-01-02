# R212: ledger in two currencies, and currency columns in every report

Tegh 5.9.9, build 5990, Schema 46, on top of R210. Release token `5990-r212-reports`. This release contains R211 (the ledger fields) and R212 (the reports).

**Schema:** four nullable columns are added to `journal_lines` on first use, outside any transaction, in the same way as R137, R141 and R181. The schema number does not change.

**Home amounts are never changed.** Debits, credits, trial balances and statements are exactly as before.

## R211: every ledger line records its transaction currency
- **New fields on each General Ledger line:**
  - transaction currency;
  - rate to the home currency;
  - transaction debit or credit.
- **New postings fill them from the source document:**
  - **Invoices, bills, debit and credit notes, expenses and bank lines:** use their own currency and rate. The receivable or payable line takes the document's exact foreign total.
  - **Payments:** carry two rates. The bank line is at the payment rate and the receivable or payable line at the document's own rate, so both show the same transaction amount.
  - **Realised exchange differences (account 6850) and FX rounding:** these exist only in the home currency and are recorded that way.
  - **Manual journals, payroll, depreciation and opening balances:** home currency.
  - **Reversals and invoice corrections:** mirror the original lines.
- **Existing entries are back-filled** with the same rules. This happens:
  - automatically before a report reads them (up to 3,000 entries at a time);
  - or on demand: `POST ledger-currency/backfill`, with `GET ledger-currency/status` showing what is left.
- Back-filling never changes a home amount. Every entry balances in each transaction currency as well as in the home currency.
- **Rounding:** a line's transaction amount is its home amount divided by its rate, to the cent. Any cent left over goes on the largest line of that side.

## R212: reports show both currencies
- **Ledger reports** (General Ledger Account Report, General Ledger Detail, Bank General Ledger Report, Day Book): each line shows Transaction Currency, Transaction Debit, Transaction Credit, Rate to Home and Home Currency, beside the home Debit, Credit and Running Balance. Totals stay in the home currency only.
- **Customer and Vendor Invoice & Note Registers:** gain Rate to Home and Home Currency. Each row already showed its own-currency and home amounts. The currency columns are now shown by default.
- **Expense Register:** gains Transaction Currency, Total in the transaction currency, Rate to Home and Home Currency.
- **Bank Transaction Report:** gains Rate to Home, Home Currency and Amount in the home currency.
- **Receivable and Payable Ageing:** show each document's transaction currency beside the home currency. The as-of amounts stay in the home currency, because a past as-of balance in the foreign currency is not stored.
- **Day Book on screen:** each General Ledger line shows its transaction amount (for example "USD 400.00 Dr") and its rate.
- **Downloads:** PDF, Excel and CSV use the same columns. Transaction amounts are formatted in each row's own currency.
- **Report Builder (your own reports) is now available to everyone.** Its catalogue gains transaction currency, rate, own-currency amounts and home currency for General Ledger lines, invoices, bills, notes, expenses, payments and bank lines. Own-currency amounts can be added up only when the report is split by currency. Otherwise it is refused with a clear message, so USD and EUR are never added together.
- Saved column choices on the registers are reset once, so the new columns appear.

## Fixes
- **New Indian company without India details:** when the India pack was on, creating a company with country India but no India details (from an import or an API client) was refused for a missing state. It now gets the general set-up in INR. The India form, which always sends the details, still creates an India company.
- **On-screen General Ledger Account Report:** it labelled its amounts CAD whatever the company's home currency. It now uses the company's home currency.

## Checks (local HTTPS test host, synthetic data)
- **New suite `81-r211`, 8/8:**
  - CAD and USD invoices;
  - a USD receipt at a different rate, with the exchange gain as a home-only line;
  - every entry balances per currency;
  - a correction's reversal mirrors the original;
  - a back-fill restores exactly the same values;
  - a back-fill across every company the test owner can open leaves no empty lines, changes no home amount and leaves no entry unbalanced.
- **New suite `82-r212`, 10/10:**
  - ledger, Day Book and bank-ledger currency columns and values;
  - the Report Builder catalogue, a per-currency summary, refusal of a mixed-currency sum, and an invoice list;
  - the invoice register;
  - the expense and bank reports;
  - the ageing currency.
- **Suites re-run:**
  - R181: 11/11, after it was made to turn the India pack off for its own run.
  - R182, R199 and R184: pass, with the tests updated for the always-on Report Builder.
  - R172: only RT-04 and RT-13 fail, as on R209.
- **Screens checked:** GL Account Report, Day Book with lines expanded, invoice register and Bank Transaction Report. All show the new columns, with no load errors.
