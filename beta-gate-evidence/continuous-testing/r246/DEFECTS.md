# R246 defects (bug-fix release, separate from Stage A)

These were logged at the owner's request on 30 Dec 2026. They are the cosmetic crawl warnings from round r245a, checked on the local test servers. Each stays open until a full round shows it gone.

| ID | Screen(s) | Problem | Count in r245a | Status |
|---|---|---|---|---|
| V-82 | Create Company, Account Access, Expense Vouchers, Opening Balances | Fields misaligned: a field much narrower than its neighbours (e.g. "Accounting Basis" 123 px beside 380 px fields) | 44 | open |
| V-83 | Preferences (16 setups), India Masters (1) | Checkboxes stretched to the row height (e.g. 18×39 px) | 17 | open |
| V-84 | Create Company (UK companies) | Canadian wording ("GST/HST", CAD) shown to a United Kingdom company | 3 | open |
| V-85 | Match and Post, Tax Code Report, Agent Center (no data yet); FAQ, General ledger and Payroll module pages | Large cards mostly empty: wasted space | 32 | open |

Not a defect: the one "mode not applied" warning is the crawler asking for Guided mode on a UK company. The app correctly refuses, because Guided mode is for Canadian companies only. The crawler's expectation will be corrected so it stops being reported.
