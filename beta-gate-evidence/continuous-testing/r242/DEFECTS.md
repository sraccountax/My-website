# R242 defects

## V-78: Guided mode sidebar never marks the page that is open (found 29 Dec 2026, about 15:10 IST, during Stage A)
Found while giving the Stage A style tools a Guided mode: every Guided sidebar item opened the right screen, but the tools
could not confirm it, because the item was never marked as the current page.

**Seen:** Guided mode at 1440 px, Canada stress company. After Money In › Invoices, the screen is the Customer Invoice & Note
Register, but "Invoices" is not highlighted and has no aria-current; only the "Money In" group is. All 24 Guided items: 0 marked.
Full Accounting: all items marked.

**Cause:** assets/tegh-activity-r22.js remembers which submenu item opened each page by the item's registry action id, and
un-marks every item whose id does not match. Guided items are built without an action id (empty), so they never matched.

**Second fault in the same code (intermittent):** the marker runs again 400 ms after each page draw. A timer left over from the
previous screen could run after the next click and file the new item under the old screen. Seen as the wrong item highlighted:
once in 56 Full Accounting items on R241 (Create Vendor showed Vendors), and in the Stage A baseline runs, where Create Customer
and Customers swapped highlight between two identical runs (UK and India edition).

**Fix:** Guided items are keyed by their menu and name when they have no action id. Each page draw gets a sequence number, and
only a draw that came after the click may record the clicked item. Full Accounting keys are unchanged.
Source: tegh-src/addons/tegh-activity-r22.js (imported byte for byte from R241, then fixed). Ships as R242.

**Tool fix found at the same time:** the Stage A style tools (style-snapshot, style-probe) never switched to Guided mode, so
the "guided" setups of the first baselines and probe were Full Accounting screens. They now set the same experience-mode key
the crawler sets and stop if the page is not in the wanted mode.

**Check:** beta-gate-evidence/continuous-testing/tools/v78-check.mjs opens every sidebar item and requires that item to be
marked as the current page. It serves candidate scripts through browser request routing, so no server file changes.
