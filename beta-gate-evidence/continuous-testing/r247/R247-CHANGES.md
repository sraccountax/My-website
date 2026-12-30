# R247: bug fixes V-87 and V-88 (on R246)

Schema stays 46. No database upgrade step. No configuration change. No accounting data changes.

These are the last 4 crawl warnings from round r246a. Both are layout changes only. No posting, tax, payroll or report figures change.

- V-87 Expense Vouchers at tablet width (≤ 820 px): the "Book an imported bank transaction" box now takes the full row. An older rule gives the form one explicit column at that width, so the box now spans both tracks.
- V-88 Tax Code Report with no tax codes: the card is compact (up to 760 px) and centred. The selection toolbar (Edit selected, Add tax code, tip) is hidden until there is a code to select; the empty state keeps its own Add Tax Code button.

Changed files: assets/tegh-portal-v5990.js, assets/tegh-foundation-r22.css, and the cache token (5990-r247-v88) in app.html, .htaccess and the assets that carry it.
