# R249: bug fix V-90 (on R248)

Schema stays 46. No database upgrade step. No configuration change. No accounting data changes. Browser code only.

Found in round r248 by the R216 browser suite (UI-06 and UI-07), with axe-core 4.14 on the rebuilt test server. WCAG 2.5.3 (label in name): three controls had a spoken name that did not contain the words they show, so a voice-control user who says the visible words cannot reach them.

- **Sidebar brand.** It showed "TEGH The Efficient General Ledger Hub" but was named "Go to Dashboard". It now takes its name from its content, plus a visually hidden ", go to Dashboard" (or ", go to Guided Home"). A space now separates "TEGH" and the tagline, which assistive technology ran together. Nothing moves on screen: both words sit in block boxes. Enter, Space and click still go home.
- **Beta notice in the top bar.** It showed "Private beta · sample data only" but was named with the full notice only. The name is now the label, then the full notice. On phones the short form ("Beta", or the label's first part) is always included.
- **Edit on the dashboard Shortcuts panel.** "Choose your shortcuts" is now "Edit shortcuts".

Changed source: `tegh-src/portal/shell/0215-installSidebarBrandHome.js`, `portal/dashboard/0162-installBetaNotice.js`, `portal/dashboard/0131-openClientDashboardDemo.js`. New test `tegh-src/tests/v90-label-in-name.test.mjs`. It fails on R248 and passes on R249.

Proof before the package: the same pages on gate (light and dark, 1440 and 390 px), with the R248 portal and then the R249 portal served in through a browser route (no server files changed).

| | R248 | R249 |
|---|---|---|
| axe label-content-name-mismatch | brand, beta notice and Edit Shortcuts at 1440 px (light and dark) | none |
| Full WCAG 2.1 A/AA scan of the dashboard | 1 rule failing | 0 violations |
| Name Chrome gives the brand | "Go to Dashboard" | "TEGH The Efficient General Ledger Hub, go to Dashboard" (spoken in capitals because of the tagline's style) |
| Enter on the brand | Dashboard | Dashboard |
