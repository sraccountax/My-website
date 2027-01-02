# R234 (on R233): defects and test gaps

| ID | Where | Actual (R233) | Cause | Fix | Evidence | Status |
|---|---|---|---|---|---|---|
| V-73 | A dialog opened from another dialog: "+ Create New Account…" in Add Vendor (and in Add Product or Service, and any wired account list inside a dialog); the bank match picker | One Escape closed both dialogs, losing what was typed in the dialog underneath, and focus went to the page; closing the top dialog with × left the dialog underneath open but released the page scroll lock | Each dialog listened for Escape on the whole page and closed itself whether or not it was on top; their close functions removed the scroll lock without checking for another open dialog | R234: Escape closes only the top dialog; close releases the lock only when no dialog is left (repairScrollLock); the create-account dialog puts focus back where it was | `v73-stack-probe.mjs` on gate2 (writes blocked by the probe): `v73-r233.txt` vs `v73-r234.txt` (after one Escape: R233 0 dialogs, unlocked, focus on page; R234 1 dialog, locked, focus in Vendor Name; close button, backdrop and second Escape still close) | Fixed in R234; verified in round r234 |

## Test gaps
| ID | What happened | Fix |
|---|---|---|
| G-41 | (My error, while fixing V-73) a `//` comment placed in the middle of a one-line statement commented out the rest of the line in Add Vendor: Escape, the backdrop and the × button no longer closed the dialog. Found by the same probe before any package was built. | All V-73 comments are `/* */`; the probe now also checks the × button and the backdrop. Rule kept: comments inside minified-style one-line code are block comments. |
| G-42 | The container restarted at 07:14 IST with services, mail helpers and the gate.test hosts entry gone (no run was going). | Restored with the G-31 steps; both servers answered 200 before any check. |
| G-43 | Gate r234a: 4 FAIL in R144 (dashboard brief and "who to chase first"): the app said 63 days late / 5 vendor invoices past due where the hand-computed expectation (for 1 Oct 2026, Toronto) says 62 / 4. | The first server runs on a pinned clock (1 Oct 2026 12:00 Toronto) and R144 expects figures for that day. `gate-resume.sh` pinned the clock without PIN_ALLOW_BACK, so the pin was refused because the previous run had left audit entries later than the new pinned time ("NOT re-pinned ... Keeping the current shift"); the server clock kept running from round r233a, crossed into 2 Oct, and every age grew by one day. Not a product fault (the brief counts correctly for its own date). gate-resume.sh now pins with PIN_ALLOW_BACK=1, as gate-run.sh does, since the database is reset straight after. My error on the way: the first fix (a sed edit) failed and I started the rerun without checking; the pin was refused again, I stopped that run (whole tree, confirmed) and fixed it. The rerun r234b is pinned to 2026-10-01 (clock-pin.txt). Evidence of the failed run: `gate1-r234a-invalid/`. |

## Round r234a (ZIP f4c04280)
- Gate2: 0 server errors after seeding and during crawls, v58 80/80 201, 2458 screens; findings 102 (the 9 Audit History notes of r233a are gone with the G-39 check fix; load notes only otherwise). `gate2-r234a/`
- Gate (first server): invalid (G-43, clock not re-pinned); rerun as r234b.

- Gate rerun r234b (first server, clock pinned to 2026-10-01): 1400 PASS, 0 FAIL, 14 INFO; per suite equal to round r233a (118 suites); no ENOTFOUND. `gate1-r234b/`
- R234 is verified on the test servers and ready on request.
