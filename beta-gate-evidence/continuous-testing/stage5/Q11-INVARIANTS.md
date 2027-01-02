# Q11: random bulk-transaction invariant tests

29 Dec 2026, IST. These are automated tests on the local gate server (R239 installed). Nothing was checked on IONOS.
Suite: `tools/q11-invariants.mjs`, which is also in `/srv/gate/t/run-all.sh` for every round from now on.

## What it does
- **Company:** creates one new synthetic Ontario corporation, with 6 customers and 5 vendors. It never touches an existing company.
- **Operations:** runs a seeded random mix through the real HTTPS API:
  - customer invoices (1–4 lines, taxable and untaxed, amounts from 1¢ to $9,999.99 × qty 5);
  - vendor invoices (inclusive and exclusive ON tax);
  - full and partial customer and vendor payments;
  - customer credit notes (posted);
  - balanced manual journals;
  - voids of unpaid invoices;
  - overpayment attempts and unbalanced journals, both of which must be refused.
- **Checks:** after every 25 operations, these invariants are recomputed in SQL (never with Tegh's own functions) and through the report APIs:

| Id | Invariant |
|---|---|
| I1 | Every journal entry balances |
| I2 / I2b | Trial balance debits = credits, and the Trial Balance report = the SQL ledger, account by account |
| I3 / I4 | AR control 1200 = sum of open invoice balances; AP control 2050 = sum of open vendor-invoice balances |
| I5 / I5b | Every document balance is between 0 and its total; amount paid ≥ payments applied |
| I6 / I6b | AR and AP ageing report totals = the subledgers |
| I7 | Balance sheet: assets = liabilities + equity |
| I8 | No journal line uses another company's account |
| I11 | A voided invoice leaves no net balance on any account |
| Q11-02 | Overpayments and unbalanced journals are refused, the document balance is unchanged, and no request returns 5xx |
| Q11-03 | Company isolation: the SHA-256 of every other company's journal lines is identical before and after |
| Q11-04 | Tamper control: deliberately corrupt an invoice balance, a journal line and a vendor-invoice balance by 1¢. Each is caught (I3; I1, I2, I7, I11; I4), and the books are clean again after undo |

## Results
| Run | Operations | Result |
|---|---|---|
| seed 20261229 (the default) | 300: 75 invoices, 58 vendor invoices, 76 payments, 268 journal entries | 4/4 PASS, 12 batches |
| seed 5 | 120 | 4/4 PASS, with every valid operation accepted |
| seed 7 | 60 | 4/4 PASS |

- **DB constraints:** the database refuses an invoice or vendor-invoice balance above its total or below zero (`invoices_amounts_ck`, `bills_amounts_ck`). The tamper control therefore uses −1¢ on a document that still has a balance.
- **Refusals were checked one by one:** they were all correct.
  - Tegh refuses a credit note whose tax doesn't follow the original invoice's tax proportions (`note_tax_mismatch`). The test now uses each invoice's actual proportion.
  - With that change, all 12 of 12 credit notes posted.
- **Defects found:** none.
