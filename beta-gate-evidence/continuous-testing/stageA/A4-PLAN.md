# Stage A A4 plan: from 2,168 `!important` flags to under 200

Written 31 Dec 2026, 14:20 IST, after A3b. The A3b method was to turn a flag off and prove nothing changed. It cannot
go further:
- About 500 flags are needed by the cascade as it stands today.
- About 1,660 flags sit in rules that no state we visit uses, so turning them off proves nothing.

Getting below 200 needs a change of structure, not more probing.

## Why the remaining flags exist
1. The sheets stack. `app.html` loads 20 sheets in order, and each later sheet patched the earlier ones. A later patch
   whose selector was less specific than the rule it patched could only win by adding `!important`. That is how 2,000+
   flags piled up.
2. Inline styles. Scripts and HTML templates set inline styles: 87 distinct properties, for example width, color,
   display and grid-column. A normal inline style beats any normal style-sheet rule. Only an `!important` rule beats it.
3. Print and accessibility. About 20 flags sit in `@media print`, `prefers-reduced-motion` and `forced-colors` blocks.
   These are the flags the goal allows to stay.

## The idea: cascade layers instead of `!important`
- Today a flag means "beat every normal declaration, whatever its specificity or order."
- A cascade layer can say the same thing without the flag. A normal declaration in a later layer beats every normal
  declaration in earlier layers, whatever their specificity.
- So the patches can move into a top layer:
  `@layer tegh-legacy, tegh-stack, tegh-overrides;`
  - `tegh-legacy` stays as it is: the old sheets already inside the foundation file.
  - `tegh-stack` holds the 20 stacked sheets, in their current order, plus the scripts' injected `<style>` blocks and the
    `<style>` block in `app.html`.
  - `tegh-overrides` holds every converted flag, as a normal declaration. It keeps the same selector, the same
    `@media`/`@supports` context, and the same relative order (file load order, then source order).

### Why this preserves behaviour
- **Against normal declarations in style sheets:** a former flag still wins, because it is in a higher layer.
- **Against other former flags:** they compare by specificity and order, exactly as they did when all were `!important`.
- **Against flags that stay:** importance still ranks above layers, so they keep winning as before.
- **Remaining risks:**
  1. Inline styles. A normal inline style beats a layered normal declaration. A flag that used to beat an inline style
     would now lose.
  2. Unlayered sheets we do not control, for example a vendor library that injects styles. Unlayered normal declarations
     beat every layer.

  Each conversion step below handles these risks explicitly.

## Steps (each one proven before the next starts)
**L1. Layer scaffolding only. No flag changes.**
- Wrap each stacked sheet in `@layer tegh-stack { … }`. Do the same for `app.html`'s `<style>`, our scripts' injected
  `<style>` blocks, and the script-loaded sheets: converter, report builder, client view.
- Declare the layer order before the first use.
- Check which unlayered sheets remain, for example vendor libraries, and what they style.
- Proof: snapshot diff against a fresh base on 10 setups, Q7 at 5 widths × 56 screens, Q8 light and dark.

**L2. Convert the provable flags (about 590).**
- 440 are in rules that coverage saw used. The snapshot proof covers them directly.
- 153 are in unused rules whose property no inline style or script ever sets. Construction covers them, because no
  inline competitor can exist.
- Tool: `layerize.js`. It moves each flagged declaration into a copy rule in `tegh-overrides`, with the same selector,
  context and order, and leaves the rest of the rule in place.
- Proof: the same snapshot, Q7 and Q8 checks, plus an inline-style check. In every visited state, list every element that
  has an inline style for a property a converted declaration matches. That list must be empty, or each entry must be
  reviewed and kept.

**L3. The 1,555 flags on properties that some inline style also sets.**
- Narrow them per element instead of per property. Pair each inline style in the templates with the classes of the
  element it sits on. A flag conflicts only when its rule can match an element that carries that inline property.
- Widen coverage so more of these rules are seen in use:
  - force `:hover`, `:focus` and `:focus-visible` with Chrome's forcePseudoState on the elements each rule targets;
  - open dialogs and form states.
- Convert in batches. Each batch gets the L2 proofs.
- The flags that really do beat an inline style get fixed at the source: the script sets a class instead of an inline
  style, or the inline style is dropped where the sheet already decides. Each of these is a small app change that gets
  its own test.

**L4. Leave fewer than 200 flags, for print and accessibility only.**
- Count them by file and by reason in the evidence.
- Add a CI guard: a test fails if a flag appears outside print or accessibility blocks.

**L5. Turn `tegh-overrides` into real components.** This is the design-system part of Stage A.
- The overrides layer is a transition, not the end state.
- Fold each override back into the rule it patches: tokens, then base, then components.
- Retire the stacked sheets one at a time, each proven with the snapshot.

## What this does not change
- Accounting behaviour, data and company isolation are untouched. These are style sheets only, plus, in L3, how a few
  scripts apply styles.
- Nothing ships. Any Stage A package is built and tested in the scratchpad only, and its own full round runs before
  release.
- Every check runs on gate2 with synthetic companies. None of it is a claim about IONOS.

## Numbers at the start (`classify.js`, cov2 coverage)
| group | flags |
|---|---|
| print / reduced-motion / forced-colors | 20 |
| in rules coverage saw used | 440 |
| unused rules, property never set inline | 153 |
| unused rules, property set inline somewhere | 1,555 |
| **total** | **2,168** |

Statically dead rules are rules whose required class or id appears in no page or script. There are 11 of them, holding
32 flags. They are noted but not worth a separate step: L2 or L3 converts them along with the rest.
