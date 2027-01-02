# R243 — bug fix V-79 (on R242)

Schema stays 46. No database upgrade step. No configuration change. No accounting data changes.

## V-79: Tegh Intelligence checked only part of the invoices for tax codes that don't match the customer's region

**What the owner saw:** on the same data, "Tegh noticed N things worth a look" gave a different number on different
test servers (125, 120, then 115 in three rounds). Many invoices with a tax code for the wrong province were never
listed.

**Cause:** the check read at most 500 invoice lines, with no fixed order. On a company with more lines than that,
the database returned an arbitrary 500 of them, so only some invoices were checked, and which ones depended on how
the rows happened to be stored. On the test company it saw about 100 of the 393 customer and tax-code mismatches.

**Fix (`api/insights_r144.php`):**
- The check now reads one row per invoice and tax code for the whole 180-day window, newest first, in a fixed order.
- Findings are grouped: one card per customer and tax code, for example "Tax code ON on 3 invoices to Client 0200
  doesn't match the customer's region", listing the first five invoice numbers. Before, every invoice had its own card.
- An invoice that was already marked "Not a problem" under the old per-invoice card stays out of its group, so
  earlier decisions are kept.
- Every other limited query in Tegh Intelligence now has a tie-break (record id or name), so the same data always
  gives the same list: duplicate vendor invoices, duplicate customer invoices, unusually large vendor invoices and
  the vendor's history, a customer's late-payment habit, bank-line suggestions and the top-five answers.

Read-only change. Tegh Intelligence still writes nothing except "Not a problem" dismissals.

## Checked (local test servers, not IONOS)
- The test company has 393 customer and tax-code pairs with a mismatch (counted directly in the database).
  With the fix, the page shows 393 tax-code cards and 406 cards in total. Before: about 100 tax-code cards, 115 in total.
- Gate suite R144 (Tegh Intelligence, 35 checks) passes with the fix, including the ON-code-to-a-BC-customer case,
  dismiss and undo, company isolation, CSRF and no outbound calls.
- Full round pending.
