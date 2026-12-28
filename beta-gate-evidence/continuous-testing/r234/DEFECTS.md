# R234 (on R233): defects and test gaps

| ID | Where | Actual (R233) | Cause | Fix | Evidence | Status |
|---|---|---|---|---|---|---|
| V-73 | A dialog opened from another dialog: "+ Create New Account…" in Add Vendor (and in Add Product or Service, and any wired account list inside a dialog); the bank match picker | One Escape closed both dialogs, losing what was typed in the dialog underneath, and focus went to the page; closing the top dialog with × left the dialog underneath open but released the page scroll lock | Each dialog listened for Escape on the whole page and closed itself whether or not it was on top; their close functions removed the scroll lock without checking for another open dialog | R234: Escape closes only the top dialog; close releases the lock only when no dialog is left (repairScrollLock); the create-account dialog puts focus back where it was | `v73-stack-probe.mjs` on gate2 (writes blocked by the probe): `v73-r233.txt` vs `v73-r234.txt` (after one Escape: R233 0 dialogs, unlocked, focus on page; R234 1 dialog, locked, focus in Vendor Name; close button, backdrop and second Escape still close) | Fixed for R234 (in test) |

## Test gaps
| ID | What happened | Fix |
|---|---|---|
| G-41 | (My error, while fixing V-73) a `//` comment placed in the middle of a one-line statement commented out the rest of the line in Add Vendor: Escape, the backdrop and the × button no longer closed the dialog. Found by the same probe before any package was built. | All V-73 comments are `/* */`; the probe now also checks the × button and the backdrop. Rule kept: comments inside minified-style one-line code are block comments. |
| G-42 | The container restarted at 07:14 IST with services, mail helpers and the gate.test hosts entry gone (no run was going). | Restored with the G-31 steps; both servers answered 200 before any check. |
