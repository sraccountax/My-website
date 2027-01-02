# R215 — full-application audit fixes (on R214)

Build 5990, schema 46. One new index (`journal_lines.txn_currency`) is added on first use. No data is changed.
The full audit register is in `beta-gate-evidence/r215-audit/REGISTER.md` of the repository.

## Fixed
- **AUD-001 (accounting check):** the Sales & Purchase Document Register's "Check postings" reported cash-basis invoices and bills as having no ledger entry. They post when paid, so they are now counted as cash-basis documents.
- **AUD-005 (public pages):** the Product and Subscriptions pages again state that payroll support is for Canada, excluding Quebec.
- **PERF-001:** bank line list (Match and Post, Bank Transaction Report). The joins to the chart of accounts use the primary key. On 3,000 bank lines, the query went from 300 to 50 ms and the API from 310 to 85 ms.
- **PERF-002:** recent ledger lines in the workspace take the 250 newest entries first. The query went from 310 to 50 ms.
- **PERF-003:** the R211 check for unfilled currency fields runs once per request, through an index. Profit and Loss went from 150 to 87 ms on 31,000 lines.
- **PERF-004:** the document posting check uses one grouped query instead of one query per document. It went from 2.3 s to 0.26 s on 7,000 documents.
- **UI-001 (accessibility):** Company Feed posts keep their article role inside the feed, and day labels no longer sit inside the feed as headings.
- **UI-002 (contrast):** Day Book "payroll" label (light mode), active feed filter and feed avatar initials (dark mode) now meet 4.5:1.
- **UI-003:** the platform users list says "No billing during beta" instead of "Not implemented".

## Verified without change
- **Security:**
  - CSRF on all 151 routes;
  - the Viewer role cannot write through any route;
  - cross-company access is refused;
  - SQL built from variables is whitelisted or parameterized;
  - stored XSS on 16 screens;
  - security headers, rate limits and uploads.
- **Accounting:** invariants hold on all 152 synthetic companies, and hand-calculated scenarios pass:
  - HST on stock purchases;
  - USD invoice paid in parts at two rates;
  - idempotent payments.
- **Layout and accessibility:**
  - 814 screen checks with no layout issues;
  - WCAG 2.1 A/AA: 0 violations on 24 screen states after the fixes.

## Tests corrected (the application was right)
- W8-01 and W13/W14: the menu item is now "Journal Entry".
- r187 UI-13: the "+ Create New Account…" option.
- BS-07 and BS-09: the current Terms and Privacy text and version.
- RT-13: the "Download ▾" menu.
- G-16b: the reconciliation wording.
- TB-01: the colour parser.

## Open (not changed)
- **AUD-004:** the Terms carry the owner's legal-review notes. This needs the owner's and counsel's decision.
- **PERF-005:** the workspace returns every invoice line (13 MB for 5,000 invoices, gzip-compressed). Lazy loading needs client changes.
- **PERF-006:** the Balance Sheet takes about 690 ms on the volume company.
- **India pack:** IN2-06 and IN2 UI-01.
- **Environment only:** DI-SCAN (OCR in this browser) and r200 UI-01 (Month-End 422 from the test clock).

## Checks
- New suite `85-r215` (cross-module accounting scenarios).
- Audit probes `sec-r215`, `xss-r215`, `integrity-r215`, `perf-r215`, `perf2-r215` and `a11y-r215` are in the evidence folder.
- Full gate on the R215 package: see the evidence folder.
- All of this was tested on the test server only. Nothing was run on IONOS.

## Deployment (staging first)
1. Back up the database and the current files on the staging site.
2. Upload the package contents over the existing installation. Keep `config/` and the secrets as they are; do not rotate app.secret.
3. No schema change: schema stays 46. On the first request that needs it, the app adds the index `journal_lines_txn_currency_idx` on `journal_lines (txn_currency)`. To roll it back: `ALTER TABLE journal_lines DROP INDEX journal_lines_txn_currency_idx;`.
4. Clear the browser cache or hard-reload; the asset token is 5990-r215-audit.
5. Check sign-in, the dashboard, Match and Post, an invoice, Profit and Loss and the Balance Sheet on a test company. Then run the document posting check (Settings) on a test company.
6. Production needs your separate authorization. Rollback: restore the previous files; the index can stay or be dropped.
