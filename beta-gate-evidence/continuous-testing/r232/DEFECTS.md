# R232 (on R231): defects and test gaps

| ID | Where | Actual | Cause | Fix | Evidence | Status |
|---|---|---|---|---|---|---|
| V-70 | Number amount fields (found on Payroll › Quick Calculation) | "1e3" refused with no message | See `../r231/DEFECTS.md` | Field marked invalid with a message | `../r231/v70-browser-probe.mjs` | Fixed in R232; verified in round r232a |
| V-71 | Reports › Audit History, every company, every width (found while explaining a crawl finding in round r232a; present since before R229) | The four filters (Period, From, To, Activity) and Apply each took a full row: 228 px of height at 1440 px; From / To had their labels beside the field while Period / Activity had them above; dates fixed at 144 px | `.srp-audit-filters` is a one-column grid in tegh-foundation-r22.css, and the R26 rule makes From / To inline labels | R233: one wrapping row with labels above the fields (62 px high at 1440 px); one field per row at phone width, all the same width (`v71-audit-filters.css`, appended to tegh-theme-r203.css) | `v71-before-*.png`, `v71-after-*.png` (gate2, CSS injected: positions measured by `v71-probe.mjs`) | Fix ready for R233 |

## Test gaps
| ID | What happened | Fix |
|---|---|---|
| G-39 | Round r232a crawl, India company, Reports › Audit History: "layout: empty", card "Critical Checks Passed" fills 10 %. New in this round only. Reproduced with the crawler's own check (`layout-probe.mjs`): the card is flagged whenever it is on screen (247 px visible or 456 px whole), because the check counts only the short text inside the check tiles, not the tiles. It was on the first screen only this round because that company's audit list held one event; in other rounds and companies it sits below the fold (top at 2412 px) and is not checked. | Not a product fault; the card shows its 8 checks in two columns. The check is left as is (it finds real empty cards); this card is listed as explained. |
| G-40 | Q9 speed baseline: 17 of 56 Canada menu items "never usable". The Q7 picture named "Banking › Match and Post" showed Upload Statement. | Q7, Q8 and Q9 opened items with `TeghPortal.invokeMenuAction(module, name)`, which silently does nothing when the name is not a registry key (it then reads a legacy list by number). For 17 items (Banking Match and Post, Reconcile Account, Transactions Report, Bank General Ledger, Bank Reconciliation; Receivables and Payables Products, Payments, Invoice Register, Trial Balance; Inventory Stock Adjustments; General Ledger and Trial Balance; Advanced Recurring) the tools kept the previous screen. So Q7 (R230 vs R232) and Q8 (axe) did not look at these 17 screens; the crawl (real sidebar clicks) did, with 0 errors. People use the sidebar, so this is not a product fault. | The tools now open items with a sidebar click and confirm the item is marked current (`tools/open-item.mjs`); a screen that does not open is listed as skipped. Q8 and Q7 are to be run again for these screens; Q9 baseline taken with the new tool. |
| (load) | 4 "slow screen" notes more than round p2g1 (Audit History, Collections, Customer Invoice & Note Register) | The gate2 round ran while the first-server gate ran (G-28); the same screens open in 2 s alone (Q9 baseline will measure them). |

## Round r232a (ZIP b1b788a7)
- Gate2: 0 server errors after seeding and during crawls, v58 80/80 201, 2458 screens = p2g1; findings 106 vs 102: G-39 and 4 load notes above, none gone. `gate2-r232a/`
- Gate (first server): 1400 PASS, 0 FAIL, 14 INFO; per suite equal to round r231c (118 suites); no ENOTFOUND. `gate1-r232a/`
- R232 is verified on the test servers and ready on request.
- Q7 R230 vs R232: only the V-66 badge pixels differ (`q7/`).
- Q8 axe on gate2 with R232, items opened by sidebar or phone card (G-40 fix): 0 violations, 0 skipped, in 6 setups (337 screens, including the 17 the earlier runs missed). `q8-axe/`
