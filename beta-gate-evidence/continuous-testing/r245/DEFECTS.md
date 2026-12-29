# R245 defects

## V-81 — Advanced accounting › Collections slow to open (3–9 s), worst on phone and tablet

- **Found:** round r244a crawl, 29 Dec 2026: 9,556 ms at 390 wide and 8,654 ms at 768 (limit 8 s). Earlier rounds 3.8–7.9 s,
  under the limit.
- **Not caused by R244:** same timing with R243's activity and register scripts served in place.
- **Measured (local gate2, deployed R244, `tools/coll-time.mjs`):** server request `advanced/workspace` about 0.5 s; screen ready
  about 3 s after the click at 390. A CPU profile (`tools/coll-prof.mjs`) shows about 2.5 s in the activity add-on's `mount`,
  mainly `arrange` and `fitToolbar` forcing layout of a 393-row stacked table (about 7,000 elements).
- **Fix (R245):** Collections shows the 50 most overdue invoices first with a count and "Show 50 more"
  (`tegh-src/addons/tegh-advanced-v5800.js`); row layout in `tegh-src/styles/tegh-foundation-r22.css`. Exports use the full list.
- **Checked with the fix (served in place):** ready 0.75–0.85 s after the click at 390, 0.67–0.70 s at 768; "Show 50 more" reaches
  392/392 with no script errors; phone screenshot checked.
- **Status:** closed. Fixed in R245 and verified in round r245a (Collections at most 3,963 ms in all 13 crawl setups, down from 9,556 ms; both slow-screen findings gone).
