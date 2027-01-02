# Q7: R230 front-end vs R232 on gate2, same data (27 Dec 2026)
Shots with q7-shots.mjs after the R230 files (app.html, .htaccess, portal, gate, preflight, theme, activity) were put back and
then restored (cmp check). Canada light and dark were taken again after G-37 (shared PHP-FPM restart) and G-38 (wait for the
report-loading card).

| Set | Screens | Identical | Small difference | Differs |
|---|---|---|---|---|
| Canada light 1440 | 56 | 49 | 7: every Banking screen, 107 px each = the menu count badge (V-66, dark text on amber) | 0 |
| Canada dark 1440 | 56 | 56 | 0 (V-66 changed only the light theme) | 0 |
| Canada light 390 | 56 | 56 | 0 | 0 |
| UK light 1440 | 56 | 56 | 0 | 0 |
| India edition light 1440 | 57 | 57 | 0 | 0 |

V-68 (Payroll Registers labels) and V-69 (theme buttons) do not show in first-open screenshots; they are covered by the crawl and
the theme suite. Result: no unexpected visual change.
