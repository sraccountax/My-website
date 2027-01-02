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

**Closed 29 Dec 2026, 17:00 IST, on the deployed R242 after round r242a** (no request routing, new company ids): Guided 24/24,
Full Accounting Canada 56/56, UK 56/56, India edition 57/57, 0 script errors.

## V-79: Tegh Intelligence checks only part of the invoices for tax codes that don't match the customer's region (found 29 Dec 2026, 17:05 IST, comparing r241a and r242a)
**Seen:** on the same seeded data, Reports › Tegh Intelligence said "Tegh noticed N things worth a look" with N = 160 (r240a),
120 (r241a), 115 (r242a); earlier rounds 113–139. Within one round all 11 setups agree, and the number did not move over 1.5 hours,
so it was not a clock or a dismissal (company_insight_dismissals is empty). R241's result put it down to the seeded data; that was
wrong.

**Cause:** api/insights_r144.php reads invoice lines with a tax code for the region check with `LIMIT 500` and no `ORDER BY`. The
Canada stress company has 1,847 such lines on 514 invoices in the 180-day window. The database returns an arbitrary 500, decided by
how the rows are stored; record ids are random, so each fresh company gets a different 500. Only about a quarter of the invoices were
checked. Counted directly in the database: 393 customer and tax-code pairs with a mismatch; the page showed about 100 of them.

**Fix (R243):** the check reads one row per invoice and tax code for the whole window in a fixed order (newest first, then number
and id). Findings are grouped into one card per customer and tax code, listing up to five invoice numbers, instead of one card per
invoice. An invoice already marked "Not a problem" under the old per-invoice card stays out of its group. Every other limited query in
the file gets a tie-break, so the same data always gives the same list. Read-only change.

**Closed 29 Dec 2026, 19:10 IST, after round r243a (r243/RESULT.md).**

**Checked with the fix on the test servers (file swapped in while no round ran, then R242 restored byte for byte):** 393 tax-code
cards, 406 in total, matching the database count; gate suite R144 35/35. Full round r243a started 17:24 IST.

## Not defects, explained
- **Report Builder at 1920 px, 6 controls instead of 28 (r242a):** the crawler took its picture while the page still said "Loading
  what you can report on…" (the catalogue request). Timed afterwards, eight times: the catalogue arrives in 0.84–1.20 s and the form
  draws every time. The crawler's wait list did not include this message; it does now (tools/inventory/runtime.mjs).
- **Payables › Create Vendor at 1440 px, 136 buttons fewer:** the vendor list was captured before paging in r241a and after it in
  r242a, the same effect as r239a/r240a the other way round.
- **Other control differences:** seeded ids (document numbers, journal line ids) only.
