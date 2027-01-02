# R244 defects

## V-80 — sidebar white bar on "Vendors" after "Create Vendor" (also Customers / Create Customer)

- **Found:** 29 Dec 2026, R243 style baselines (base1r243 vs base2r243): the white-bar item swapped between runs on
  ca-light-1920 Create Vendor, India edition Create Vendor and UK Create Customer.
- **Reproduced (local gate2, deployed R243):** timing trace after Vendors → Create Vendor, 8 repeats at 1920: the
  current-page mark stayed on Create Vendor while `active` (white bar) landed on Vendors at 0–600 ms, varying by run.
  A call-stack trace showed `navigation()` in `tegh-registers-r23.js` setting `active` on Vendors when the vendor
  register finished drawing. The strengthened sidebar check fails 54/56 on Canada (Create Customer, Create Vendor).
- **Cause:** two sidebar markers. The activity marker files the clicked entry per screen; the register add-on marks
  by screen name. Vendors and Create Vendor open the same screen (`vendors`), so they disagreed. The white bar shows
  for `active` without `aria-current="page"`, so it appeared on the wrong item.
- **Fix (R244):** the activity marker also owns `active`; the register add-on stands back when the marker knows the
  screen (`window.TeghSubnavMarker.owns`). Source: `tegh-src/addons/`.
- **Checked with the fix (local gate2, assets served in place):** sidebar check Guided 24/24, Canada 56/56, UK 56/56,
  India edition 57/57, 0 script errors; trace in both orders and for Customers → Create Customer: one entry at every
  sample, no white bar.
- **Test strengthened:** `tools/v78-check.mjs` now requires the `active` item to be the clicked item and no stray
  white bar.
- **Status:** fixed in R244; full round r244a started 21:01 IST.
