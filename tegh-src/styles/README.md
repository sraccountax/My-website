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

## Cascade layers (A4 L1, 31 Dec 2026)
- `app.html`'s inline `<style>` is the first style in the document. It opens with
  `@layer tegh-legacy, tegh-stack, tegh-overrides;`, and that statement fixes the layer order.
- The order statement is repeated at the top of `tegh-foundation-r22.css`.
- Each stacked sheet keeps its existing top-level `@layer tegh-legacy { … }` blocks. Everything else goes, in its original
  order, into one `@layer tegh-stack { … }` block. This also applies to `app.html`'s inline `<style>` and to the sheets
  scripts load: the converter and the report builder.
- `tegh-client-view-r133.css` is loaded alone by `client-view.html`, so it stays unlayered.
- `tegh-overrides` is empty for now. A4 L2 and L3 move `!important` declarations into it as normal declarations (see
  `beta-gate-evidence/continuous-testing/stageA/A4-PLAN.md`).
- `tests/styles-layers.test.mjs` fails on any unlayered top-level rule. It also enforces an `!important` budget, which
  may only go down.
- `app.html` source: `../pages/app.html`, imported from the R247 build that gate2 serves. The package step copies it and
  sets the release token, as it does for the add-ons.

## Retired (A1, 29 Dec 2026)
Eight sheets were shipped but never loaded: no page or script names them, and the gate and gate2 access logs (every round
since 29 Dec 04:52 UTC) hold no request for any of them. Their rules already live, without `!important`, inside
`tegh-foundation-r22.css` (`@layer tegh-legacy`, see its "Original asset" comments). Removed: tegh-invoice-reports-r20,
tegh-layout-r15, tegh-output-hotfix-v5710, tegh-professional-output-v5950, tegh-reference-r19, tegh-shell-v5950,
tegh-workspace-r17, tegh-workspace-r18. `!important` 6,920 → 4,212. A copy left on a server by an upgrade does no harm.

## Tools (`../tools/styles/`)
- `style-snapshot.mjs`: computed style of every rendered element and its ::before/::after on every menu screen (Chromium
  DOMSnapshot); `--diff a b` lists every property that changed. `CSS_DIR=<dir>` serves candidate sheets by request routing,
  so nothing on the server changes.
- `mark.js` + `style-probe.mjs`: marks each rule that has `!important`, then on every screen turns the `!important` off one
  rule (then one property) at a time and checks whether any computed value changes on the matched elements, their
  ::before/::after and, for inherited properties, their descendants.
- `expand.mjs` + `unmark.js`: drops `!important` only where every longhand it sets was matched, tested and changed nothing
  in every probed setup. Declarations never seen applied (hover, focus, dialogs) keep it.
- `styles-run.sh`: runs the snapshot or the probe in 9 setups (Canada light/dark 1440, 390, 768, 1920, Guided light 1440 and
  dark 390, UK 1440, India edition 1440).

## Goal (FORWARD-PLAN-2026-12-28.md, Stage A)
Tokens, base styles and components; module styles next to their modules; the stacked files retired one at a time;
`!important` from 6,920 (R241, all 31 files) to under 200, kept only for print and accessibility. Every step is proved with the
computed-style snapshot (`tools/style-snapshot.mjs`), Q7 screenshots and Q8 axe.
