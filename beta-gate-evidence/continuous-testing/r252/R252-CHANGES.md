# R252: V-92 and Stage A L3 (test server only, not shipped)

## V-92: spoken names that left out words on screen (WCAG 2.5.3, label in name)
Found by the Q8 axe scan of R251 on gate2, 1 Jan 2027, 04:31 IST.
- The scan was clean on 31 Dec because that scan ran in the old container.
- The rebuilt container installed axe-core 4.14.1, which runs this check. Light and dark at 1440 px: 56 screens,
  58 elements.

| Control | Shown | Spoken before | Fix |
|---|---|---|---|
| Sidebar Banking row (companies with unmatched bank lines; Limits L1 has 2,500) | `Banking 2500` (the core app adds the count in an `<em>`) | "Banking" | The name includes the count. Three scripts name these rows: `shell/0090-navLabel.js`, the compact labels in `tegh-premium-v5700.js` and `tegh-reference-r19.js`. All three now add it, and put a real space before the count, because without it the shown text reads `Banking2500`. |
| "Full label" description on clipped sidebar rows | — | "Full label: Banking2500BK" (it included the hidden compact code) | Built from the visible text only (`innerText`). |
| Invoice Intelligence drop zone | "Drop supplier invoice PDFs here or choose files · …" | "Upload supplier invoice PDFs" | No aria-label, so the button is named by the words it shows. |

**Proof on gate2**
- Q8 ran with the fixed scripts served (`JS_DIR`, Limits L1). Light 1440, dark 1440 and light 390 each had 56 screens and
  0 violations.
- Before the fix: 58, 58 and 1 elements.
- On gate (ON Corp), the drop zone went from 1 violation to 0.
- `tests/v92-l3-inline.test.mjs` guards the drop zone.

## Stage A A4 L3
See `../stageA/a4/README.md`, section L3. The `!important` flags went from 2,168 to 21 (print, reduced motion, forced colors,
and the separately loaded client-view sheet). The script changes that go with it:
- `tegh-activity-r22.js`: no inline rail padding on `.r22-workspace`.
- `tegh-registers-r23.js`: no inline order on the search field.
- Settings cards (Site Release settings, Account & Access) set their width as `--srp-col`, not as an inline `grid-column`.

Nothing here was checked on IONOS.
