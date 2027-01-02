# R233 (on R232): V-71

| ID | Where | Fix | Evidence | Status |
|---|---|---|---|---|
| V-71 | Reports › Audit History filters one per row (see `../r232/DEFECTS.md`) | One wrapping row, labels above the fields; one field per row on a phone | Installed R233 on gate2: filter row 62 px high at 1440 px (4 fields of 200 px and Apply in one row); at 390 px every field 323 px wide (`v71-r233-*.png`) | Fixed in R233; verified in round r233a |

## Round r233a (ZIP 89ce86b8)
- Gate (first server): 1400 PASS, 0 FAIL, 14 INFO; per suite equal to round r232a (118 suites); no ENOTFOUND. A container restart at about 03:09 IST did not stop the run (services, hosts entry, mail helpers and the gate kept running). `gate1-r233a/`
- Gate2: 0 server errors after seeding and during crawls, v58 80/80 201, 2458 screens = p2g1; findings 114 vs 102: 9 x the Audit History check-tile note (G-39: the card now reaches the first screen because the filters take one row; the layout check is corrected) and 3 load notes; none gone. `gate2-r233a/`
- Q7 R232 vs R233 on gate2 (same data), items opened by sidebar or phone card (G-40 fix): 281 screens identical, 0 small, 0 differ, 0 skipped (Canada light, dark and 390 px, UK, India edition), including the 17 screens the earlier Q7 runs missed (checked: the Match and Post shot shows Match and Post). V-71 is on Reports › Audit History, which is not a sidebar item; it is checked above. `q7/`
- R233 is verified on the test servers and ready on request.
