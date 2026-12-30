# R246 defects (bug-fix release, separate from Stage A)

These were logged at the owner's request on 30 Dec 2026. They are the cosmetic crawl warnings from round r245a, checked on the local test servers. Each stays open until a full round shows it gone.

| ID | Screen(s) | Problem | Count in r245a | Status |
|---|---|---|---|---|
| V-82 | Create Company, Account Access, Expense Vouchers, Opening Balances | Fields misaligned: a field much narrower than its neighbours (e.g. "Accounting Basis" 123 px beside 380 px fields) | 44 | 43 gone in r246a; the Expense Vouchers case at 768 px continues as V-87 (R247) |
| V-83 | Preferences (16 setups), India Masters (1) | Checkboxes stretched to the row height (e.g. 18×39 px) | 17 | closed (r246a: 0) |
| V-84 | Create Company (UK companies) | Canadian wording ("GST/HST", CAD) shown to a United Kingdom company | 3 | closed (r246a: 0) |
| V-85 | Match and Post, Tax Code Report, Agent Center (no data yet); FAQ, General ledger and Payroll module pages | Large cards mostly empty: wasted space | 32 | 29 gone in r246a; Tax Code Report with no codes continues as V-88 (R247) |
| V-86 | Tegh Assist | Subtitle under "Review What Needs Attention" was white text on a light banner and unreadable. Found while checking V-85; the crawler did not flag it. | n/a | closed (r246a round, screen checked on gate) |

Not a defect: the one "mode not applied" warning is the crawler asking for Guided mode on a UK company. The app correctly refuses, because Guided mode is for Canadian companies only. The crawler's expectation will be corrected so it stops being reported.

## Fixes so far (source only; checked on gate by serving the changed files, not yet a full round)

- V-84: a new company now starts in the active company's country (it was always Canada), so a UK or India owner no longer sees the CAD/GST note.
- V-82: the select behind the Accrual/Cash cards is no longer a tab stop. Password & security uses one field per row. The Opening Balances "Show" filter is at least 12rem wide.
- V-83: the 39 px minimum input height no longer applies to radio buttons and checkboxes (now 18×18).
- V-85: the Help Centre lists questions in two columns from 1100 px. The Tegh Assist "No findings" note is compact and centred.
- V-86: the Assist banner is removed from an old white-text rule.
- Crawler: the misaligned-fields check now skips visually hidden controls, as the other checks already did. A Guided request on a non-Canadian company now expects full accounting, and the crawler flags it only if Guided mode does open.
- V-82: the Expense Vouchers "Book an imported bank transaction" box now takes its own row.
- V-85: the Match and Post prompt panel is as tall as its message and stays in view (sticky). A Tax Code Report with no codes explains what to add and offers Add Tax Code.
- V-85: on module pages a lone option, or the odd one out in a two-column list, spans the row at tablet width.

All of V-82 to V-86 are fixed in source. They stay open until the R246 full round shows them gone.

## Round r246a (30 Dec 2026)

Findings 97 → 4. V-83, V-84 and V-86 are closed, and the crawler expectation is corrected. The rest of V-82 and V-85 continues as V-87 and V-88 in ../r247/DEFECTS.md.
