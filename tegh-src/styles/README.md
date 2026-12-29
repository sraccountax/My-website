# Tegh style sheets (Stage A: design system)

Imported 29 Dec 2026 from the shipped R241 package, byte for byte (`assets/*.css`). From now on these are the source; the
package step copies them into `assets/`. No release token inside (the pages add `?v=<token>` when they load them).

## What loads what (R241)
`app.html`, in this order (later files win at equal specificity):
1. tegh-foundation-r22.css (holds older sheets inside `@layer tegh-legacy`; their "Original asset" comments name them)
2. tegh-activity-r22.css · 3. tegh-registers-r23.css · 4. tegh-navigation-r24.css · 5. tegh-audit-r25.css · 6. tegh-r26.css
7. tegh-r27.css · 8. tegh-reference-r29.css · 9. tegh-mobile-r30.css · 10. tegh-polish-r32.css · 11. tegh-r119.css
12. tegh-r120.css · 13. tegh-r157.css · 14. tegh-invoice-intel-r170.css · 15. tegh-feed-r171.css · 16. tegh-dashboard-r177.css
17. tegh-r182.css · 18. tegh-signin-r173.css · 19. tegh-dark-r193.css · 20. tegh-theme-r203.css (media="screen")

Loaded by a script when its screen opens: tegh-bank-converter-v5990.css (statement converter), tegh-report-builder-r184.css
(report builder). Loaded by `client-view.html`: tegh-client-view-r133.css.

## Goal (FORWARD-PLAN-2026-12-28.md, Stage A)
Tokens, base styles and components; module styles next to their modules; the stacked files retired one at a time;
`!important` from 6,920 (R241, all 31 files) to under 200, kept only for print and accessibility. Every step is proved with the
computed-style snapshot (`tools/style-snapshot.mjs`), Q7 screenshots and Q8 axe.
