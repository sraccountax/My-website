# Stage A, step A3a: remove style rules that can never match

Checked on the local test server gate2 on 30 Dec 2026, 11:42 to 12:55 IST. This is not IONOS. Nothing is shipped; this goes into the Stage A package and its own full round.

| Measure | After A2 | After A3a |
|---|---|---|
| Style rules | 16,825 | 14,862 |
| Rules removed (no selector can match) | | 1,963 |
| Selectors removed from mixed lists | | 376 |
| `!important` | 2,948 | 2,901 |
| Style bytes | 2,177,238 | 1,970,740 (−9.5%) |

## How "can never match" was decided (tools/deadcss.js)

A selector is dead when a class, id or attribute name it requires appears nowhere in the deployed web root. That covers 385 JS, MJS, HTML, PHP, JSON, SQL, Markdown, TXT, SVG and .htaccess files; the style sheets are excluded. Anything inside :not(), :is(), :where() or :has() is not treated as required. A token also counts as used when the code builds class names from its prefix (`'foo-'+x`, `` `foo-${x}` ``; 167 such prefixes), or, for data-* attributes, when its dataset name appears. Every check errs toward keeping a rule. Spot checks of the missing tokens (click-row, sra-mark, srctl-shell, r23-view, r27-report-catalogue, srp-module-route-switch) found them only in style sheets. The per-file counts and examples are in dead-rules-report.json.

## Proof that nothing visible changed

A container restart at about 11:30 IST changed how the test browser measures text. Against the morning baseline (base1r247), the unchanged R247 styles themselves now differ by 0.25–0.3 px on report headings, with a few pixels per screen. So the comparison is made against a fresh baseline (base2r247), taken after the restart from the unchanged styles.

- Computed styles, every element, 9 setups (style-diff-base2r247-a3a.txt): differences only of the two kinds seen between two runs of the same build: the toolbar margin flip, and 10 transient elements. Canada light 1440, Guided light 1440, UK and India: 0 differences.
- Q7 screenshots, light 1440, dark 1440, 390, 768, 1920 (280 screens): all pixel-identical to base2r247.
- Q8 axe, light and dark: 0 violations.
- The morning-baseline comparison is kept for the record (style-diff-base1r247-a3a-before-restart-baseline.txt). The fresh baseline shows the same shifts against the morning one (base1 vs base2: 6, 10 and 8 screens on the three setups checked).
