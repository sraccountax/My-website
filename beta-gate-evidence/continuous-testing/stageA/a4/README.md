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

## Next
L2 and L3: move the flags into `tegh-overrides` in groups that can be proven. A whole group must move at once, so that no
flag left behind starts beating a converted one. Inline styles are handled element by element, using `inline-els.json`.
