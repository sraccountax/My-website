# Stage A, step A2: remove the `!important` flags that change nothing

Checked on the local test server gate2 (same data, same pinned clock), on 30 Dec 2026 between 07:16 and 09:20 IST. This is not IONOS. Nothing is shipped; the source change goes into the Stage A package and its own full round.

| Measure | Before (R247) | After A2 |
|---|---|---|
| `!important` in tegh-src/styles | 4,212 | 2,948 |
| Candidates probed | 1,527 | |
| Kept (each one changes a computed style on some screen) | | 263 |
| Removed | | 1,264 |

How the removable set was found: the set probe (tools/style-setprobe.mjs) switched candidate flags off in groups on 9 setups (Canada light/dark 1440, 390, 768, 1920; Guided light 1440 and dark 390; UK; India edition). Any group that changed a computed style was split until the responsible flags were found and kept. The kept set carried from one setup to the next (setp5.log, setp5-keep.json).

Proof that the change is invisible:

- Computed styles, every element on every menu screen, 9 setups (style-diff-base1r247-cand3r247.txt): 516 screens. The only differences are the two kinds that also appear between two runs of the same build (noise-r243.txt): the `div.top-actions` left margin flipping on one screen, and 10 transient elements present in one run only. Guided, UK and India: 0 differences.
- Q7 screenshots, pixel for pixel, light 1440, dark 1440, 390, 768, 1920: 280 screens, all identical (q78r247.log).
- Q8 axe (WCAG 2.0/2.1 A and AA), light and dark: 0 violations before and after (q8-*.json).
- Source check: with whitespace and the `!important` token stripped, every changed file is identical to the previous commit.

Q7 and Q8 can now serve candidate style sheets to the test browser (CSS_DIR), like the snapshot tool. Change in tools/q7-q8-css-override.diff.

Next (A3 onwards, per FORWARD-PLAN): tokens, base styles and components, module styles beside their modules, and retiring the stacked style files one at a time. Target under 200 flags (print and accessibility only).
