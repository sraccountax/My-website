# R247 defects (bug-fix release, separate from Stage A)

The 4 crawl warnings left in round r246a (30 Dec 2026). Each stays open until a full round shows it gone.

| ID | Screen(s) | Problem | Count in r246a | Status |
|---|---|---|---|---|
| V-87 | Expense Vouchers, 768 px | "Book an imported bank transaction" box sat beside Vendor, 12 px out of line. At ≤ 820 px an older rule sets one explicit grid column, so "1 / -1" spanned only that column. | 1 | fixed in source; checked on gate at 768 (box 694 px, full row), 390 and 1440 px |
| V-88 | Tax Code Report, no tax codes (UK, India; 3 setups) | Card 1,168 px wide with content filling 20%, plus a selection toolbar with nothing to select | 3 | fixed in source; checked on gate with a UK company: card 760 px, centred, toolbar hidden |
