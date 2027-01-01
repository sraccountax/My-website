# Stage A A4: from `!important` to cascade layers

The plan is in `../A4-PLAN.md`. Every check below ran on the gate2 test server (https://gate.test:8445, synthetic
companies only). None of it ran on IONOS.

## L1: layer scaffolding, done 31 Dec 2026
No declaration changed. The flag count stays at 2,168.

**What changed**
- `@layer tegh-legacy, tegh-stack, tegh-overrides;` is declared first, in `app.html`'s inline `<style>`. It is repeated
  at the top of the foundation sheet.
- Every stacked sheet keeps its `@layer tegh-legacy` blocks. The rest of each sheet, in its original order, moves into
  one `@layer tegh-stack` block. The same applies to `app.html`'s inline `<style>`.
- The tool is `tools/layer1.js`. It checks that each file keeps the same number of flags.

**Checks before the change**
- Which other styles reach the app document:
  - The scripts' `<style>` blocks all go into separate print and export windows: payslips, reports, documents.
  - The one exception is a `@view-transition` rule, which has no declarations.
  - pdf.js inserts `@font-face` rules only.
  - So no unlayered sheet is left to start beating the layers.
- `client-view.html` loads only `tegh-client-view-r133.css`, so that sheet stays unlayered.
- `tools/layer-check.mjs`, run in a browser, confirmed that the candidate was actually served:
  - all 20 sheets were served from the candidate;
  - the inline `<style>` starts with the layer statement;
  - every sheet starts with its layer blocks.

**Proof** (`tools/a8-chain.sh`)
1. Snapshot diff on 10 setups against the current styles: the cand7 snapshot from the same day, which matches
   `tegh-src/styles` after 0ceade3 (`evidence/style-diff-cand7-cand8.txt`).
   - Only known noise appeared: the `div.top-actions` margin flip (12 elements) and the transient "10 only in A/B"
     elements.
   - India and UK were identical.
2. Q7: all 280 screens are identical (56 screens × 5 widths, `evidence/q7diff-c8-*`).
3. Q8: 0 rules violated, in light and in dark (`evidence/q8-c8-*.json`).
4. Local CI checks:
   - the build passed;
   - all unit tests passed, including the new `tests/styles-layers.test.mjs`;
   - typecheck found 0 errors;
   - the secret scan found 0 findings.

The new test fails on any unlayered top-level rule and on any rise in the flag count. A negative check showed it fails
when an unlayered `!important` rule is added.

**Harness changes**
- `style-snapshot2.mjs`, `q7-shots.mjs` and `q8-axe.mjs` can serve a candidate `app.html` (`APP_HTML`), as well as
  candidate sheets (`CSS_DIR`), without touching the server.
- `a3b-run.sh` passes the candidate through with `APP`, and `q78.sh` does the same.

**Input for L3:** `evidence/inline-els.json` lists every inline style in the served pages and scripts, with the element's
tag and classes. Built by `tools/inline-els.js`.

## L3: every flag into the overrides layer, 1 Jan 2027
The flag count went from 2,168 to 21: 18 in print, reduced-motion and forced-colors blocks, and 3 in
`tegh-client-view-r133.css`, which `client-view.html` loads on its own, outside the layers.

**What changed**
- `tools/layerize.js` moves each flagged declaration into `@layer tegh-overrides.stack` (from stacked sheets) or
  `@layer tegh-overrides.legacy` (from the legacy blocks) at the end of its sheet, as a normal declaration. It keeps the
  selector and the `@media`/`@supports` context.
  - The order is now `@layer tegh-legacy, tegh-stack, tegh-overrides.stack, tegh-overrides.legacy;`.
  - Legacy flags go last because important declarations count the layers in reverse, so a legacy flag used to beat a
    stack flag.
- `tests/styles-layers.test.mjs`:
  - checks the new order and blocks;
  - fails on any `!important` outside a print, reduced-motion, forced-colors or contrast block (the L4 guard);
  - caps the count at 21.
  - A negative check showed it fails when one stray flag is added.

**Inline styles that a flag used to beat.** After L3, a normal inline style wins over these declarations, so each case
was fixed in the app:
- The snapshot `CONFLICTS` check on 10 setups found 3 distinct cases (`evidence/` and the base10 `*.conflicts.json`).
- All three were inline styles that never took effect, because a flag overrode them. The scripts no longer set them:
  - `tegh-activity-r22.js`: the scroll rail's inline `padding-right:22px` is no longer set on `.r22-workspace`.
  - `tegh-registers-r23.js`: no inline `order` on the register search field (the sheet's `order:20` places it).
- A source search found one more pattern: settings cards with an inline `grid-column`, which a flagged phone rule turned
  into full width (Site Release settings, Account & Access). The crawl does not open those screens. Their width is now
  `--srp-col`, read by `html body .srp-grid>.srp-card[style*="--srp-col"]`, so the phone rules still win.
- `tests/v92-l3-inline.test.mjs` guards these source fixes.

**Proof on gate2** (R251 served as base, synthetic companies)
1. Snapshot diff on 10 setups, cand10 against base10 (`cssx/diff-base10-cand10.txt`):
   - The only layout differences were the register search order and the workspace padding, both fixed in the scripts above.
   - `transition-*` on the 7 sidebar chevrons also differed, but that comes from the harness. The snapshot adds its own
     unlayered freeze rule, `*{transition:none!important}`. In base a layered flag beats an unlayered important rule, so
     the chevron kept its transition. In cand the freeze wins.
   - A live check (CDP matched styles, reduced motion, Upload Statement) shows the same computed transition in both.
   - Repeating the pair in reverse order gave the same diff, so it is not leftover test state.
2. Q7: 280 of 280 screens are pixel-identical (56 screens × 5 widths).
3. Q8: no new rule, and nothing beyond the V-92 label-in-name finding that base has too.
4. Second pass (`tools/a11-chain.sh`, 06:46 to 07:32 IST): cand10 with the bug-fix scripts served (`JS_DIR`), against base10
   (`evidence/l3/diff-base10-cand10j.txt`).
   - The padding and order differences are gone.
   - Left over: the same `transition-*` harness artifact, the known transient "10 only in B" elements, and 2 UK screens with
     different used widths. Those screens were Match and Post (the closing-balance box) and Reconcile Account (table
     columns), with no declared property changed.
   - A fresh base snapshot of UK taken at 07:40 IST matches cand10j exactly on those widths, and differs from base10 taken
     at 04:5x IST. So the widths follow content that changed with time, not the style sheets.
   - Q7 with the bug-fix scripts: 280 of 280 screens identical (`evidence/l3/q7diff-c10j-*`).
   - Q8 in this chain cannot serve scripts, so V-92 still shows there. V-92 was checked separately with the fixed scripts:
     0 violations (`../../r252/R252-CHANGES.md`).

Nothing here was checked on IONOS.

## L4: fewer than 200 flags, print and accessibility only (1 Jan 2027)
21 flags are left, against a target of under 200. CI fails on any flag outside a print, reduced-motion, forced-colors or contrast
block (`tests/styles-layers.test.mjs`), and on any rise in the count.

| Sheet | Reason | Flags |
|---|---|---|
| `tegh-r27.css` | print | 9 |
| `tegh-r27.css` | forced-colors | 1 |
| `tegh-r157.css` | print | 2 |
| `tegh-r157.css` | prefers-reduced-motion | 1 |
| `tegh-feed-r171.css` | print | 1 |
| `tegh-dashboard-r177.css` | prefers-reduced-motion | 1 |
| `tegh-bank-converter-v5990.css` | prefers-reduced-motion | 3 |
| `tegh-client-view-r133.css` (client view page only, not layered) | prefers-reduced-motion | 2 |
| `tegh-client-view-r133.css` | `[hidden]{display:none!important}`, so that hidden content stays hidden (accessibility) | 1 |

The client-view sheet is loaded by `client-view.html` alone and is not layered, so the guard skips it. Its `[hidden]` flag
makes sure the `hidden` attribute always hides content, which is an accessibility rule.

## L5, round 1: 886 of 1,137 override rule groups folded (1 Jan 2027)
The overrides layer is a transition. L5 moves each override back into the sheet's main block (`tegh-stack`), where it competes by
specificity and order like any other rule.

- **Why not all at once:** a wholesale fold of the 12 smallest sheets (`evidence/l5/diff-b1-wholesale.txt`) changed real styles
  (wider filter fields, bank toolbars 18 px taller, the invite-code font, a note colour). Those rules only win because of the layer.
- **Fold probe** (`tools/fold-probe.mjs`, `tools/foldmark.js`): every top-level child of each overrides block is a unit. The
  probe page holds each unit twice, in place and at the end of the sheet's `tegh-stack` block, and switches between them by
  rewriting selectors. On every screen it folds all units at once, compares every computed value they set (elements and
  `::before`/`::after`), and bisects any change to the units responsible. Those stay. Sign-in states, top-bar panels and Create
  items are probed too. It ran over the 10 setups, 10:26 to 11:47 IST, each setup starting from the previous keep list; it
  ended stable (`evidence/l5/probe/`, `evidence/l5/keep1.json`).
- **Result:** 886 units folded, 251 kept. The bank converter, dark and report builder sheets have no overrides block any more.
- **Proof** (`tools/l5-pair.sh`, 11:47 to 12:48 IST): for each setup, the installed sheets and the folded sheets were
  snapshotted back to back (`evidence/l5/diff-f1-paired.txt`). 4 setups were identical on every screen. On the other 6, the only
  difference was the top bar's auto margin (`div.top-actions`), moving both ways on 15 screens, plus the usual transient elements.
- **Control** (12:49 to 13:12 IST): the same paired run with identical sheets on both sides showed the same margin moving both
  ways (`evidence/l5/diff-aa-control.txt`). It is timing, not the sheets.
- **Screenshots and axe** (`tools/q78-l5.sh`, to 13:42 IST): 280 of 280 screens pixel-identical at light 1440, dark 1440,
  light 390, light 768 and light 1920 (`evidence/l5/q7diff-f1-*`); axe 0 violations, light and dark, both sides.
- Unit tests and the typecheck pass; the flag count is unchanged at 21.

## L5, round 2: 7 more folded, 244 left (1 Jan 2027)
- The probe ran again over the 251 kept units, on top of the round 1 sheets (13:43 to 14:56 IST, `tools/l5-chain2.sh`). Only 7
  more could move (`evidence/l5/keep2.json`): the rest lose to another rule on their own.
- Paired snapshots (14:56 to 15:59 IST, `evidence/l5/diff-f2-paired.txt`): the only property difference is the same top-bar
  margin as the control; the rest is transient elements.
- 244 override units remain. They need hand work (see Next).

## L5: probe fault found and fixed (1 Jan 2027, 16:35 IST)
The fold and why probes re-read each rule's selector on every screen, after the previous screen had left the moved copies
switched off. So from the second screen of each page load, "fold" really tested deleting the override.
- **Rounds 1 and 2 stay valid.** A deletion that changes nothing means folding changes nothing either: the winner is then the
  override itself or the rule that wins without it, and both give the same value. Rounds 1 and 2 were also proven directly by
  paired snapshots and screenshots.
- **The test was too strict.** Some of the 244 kept units may fold safely, and the why probe's 149 "no rival" results were
  this fault.
- **Fix:** both probes keep each rule's original selector for the life of the page. The why probe also puts every rule back
  as it was. Round 3 reruns the fold probe over the 244 (`tools/chain3.sh`).

## L5, round 3: 84 more folded, 160 left (1 Jan 2027)
- The fixed fold probe ran over the 244 on all 10 setups (16:39 to 17:56 IST, `tools/chain3.sh`). 84 more units fold
  safely; 160 stay (`evidence/l5/keep3.json`). This confirms the fault made rounds 1 and 2 too strict.
- Paired snapshots (17:56 to 18:59 IST, `evidence/l5/diff-f3-paired.txt`): the only property difference is the same
  `div.top-actions` margin that swings both ways in the A/A control; the rest is the known 10-element transients. UK and
  India setups: 76/76 and 77/77 screens identical.
- 12 sheets changed. The unit tests pass, the typecheck shows 0 errors, and 21 `!important` flags remain.

## L5, why probe on the 160 kept units (1 Jan 2027, 19:01 to 19:31 IST)
The fixed why probe folded each kept unit on its own and named the rule that then wins (`evidence/l5/why4.json`, one entry
per unit: property, element, wanted and got values, and the rival's sheet, layer and selector).
- 155 of 160 explained, across 102 different rival rules. The largest group is 7 units; most rivals have 1 or 2.
- 74 lose to a more specific `tegh-stack` rule. They are real overrides: folding them needs a specificity change.
- 75 lose to another kept override. They are overrides layered on overrides.
- 6 change a value without a single rival. 5 were not reproduced on their own.
- **Decision:** L5 stops here. There is no cluster left that one fix would release, and hand-raising the specificity of
  about 150 rules to remove a cascade layer would make the sheets harder to maintain, not easier. The 160 units stay in
  the named `tegh-overrides.stack` layer, with no `!important`, and `why4.json` records why each one is needed.
  Rounds 1 to 3 folded 977 of the 1,137 units (86%).

## Next
- Stage A round: build the R253 test package with L5 (in /srv only), run gate, gate2, crawl, Q7 and Q8.
- Later, when a sheet is next edited for a feature: fold its overrides in by hand using `why4.json`.
