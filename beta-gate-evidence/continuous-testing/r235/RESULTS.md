# R235 (R234 + P3 shared screen parts): test results

ZIP d1f5fc5f (scratchpad/r235), browser file built from tegh-src at faf0472, server patch p3/q6-site-settings.patch.

## Round r235a
- Gate (first server, clock pinned to 2026-10-01): 1400 PASS, 0 FAIL, 14 INFO; per suite equal to r234b (118 suites); no ENOTFOUND. `gate1-r235a/`
- Gate2: 0 server errors after seeding and during crawls, v58 80/80 201, 2458 screens = r234a; findings 100 vs 102 (two load notes on Collections gone, none new). `gate2-r235a/`
- Q7 R234 vs R235 on gate2 (same data, items opened by sidebar / phone card): 281 screens; all identical except
  Receivables › Customer Invoices and Payables › Vendor Invoices (200–560 px each, every setup): the required labels in Title
  Case ("Vendor Invoice Number", "Due Date") instead of R234's sentence case = V-72, the expected change (`q7/v72-*.png`, R234 top,
  R235 bottom). None skipped.
- Q8 axe on gate2 with R235: 0 violations, 0 skipped, in 6 setups (337 screens).
- Q9 speed against the baseline (p3/q9-baseline): 0 screens over budget in all 3 sets (Canada 1440 and 390, India edition).
- Switch (Site & Release Settings › Shared screen parts, set through the screen as the platform owner; auth/me then reports
  the value): Off gives the R234 behaviour (stacked dialogs: focus ends on the page; Vendor Invoices labels "Vendor invoice
  number", "Due date"), Everyone gives P3 (focus back on the Vendors button; "Vendor Invoice Number", "Due Date").
  `sw-off.txt`, `sw-on.txt`; the setting was put back to Everyone.
- Void dialog (General Ledger › Journal Entry › Records › Void, writes blocked): opens locked; Escape, backdrop and × close
  and release the lock. Found: the focus then went to the page, because the Records menu closes on the click before the
  dialog opens. Fixed in tegh-src (uiModal falls back to the last clicked control, and to the summary of a closed menu): the
  focus now returns to "Records". This changes the browser file, so the package is rebuilt as R235b and tested again.
- Not reached in a browser (no opener in the test data): held-customer notice, Transfer Ownership, invoice correction and
  history, confirmations. Their change is limited to the scroll-lock release and uiModal, which the dialogs above exercise.

## R235b (ZIP 5ff71839: R235 + the uiModal focus fix, tegh-src 7f2905b)
- Gate r235b (clock pinned 2026-10-01): 1400 PASS, 0 FAIL, 14 INFO; per suite equal to r235a. `gate1-r235b/`
- Gate2 r235b: 0 server errors, v58 80/80 201, 2458 screens; findings 101 vs 100: one "slow screen" note on Advanced
  accounting › Collections at 390 px (a known slow screen on the stress company, within its Q9 budget), none gone. `gate2-r235b/`
- Installed R235b: Void dialog closes with Escape, backdrop and ×, releases the lock, focus back on "Records"; stacked dialogs as before.
- R235b is verified on the test servers and ready on request. The only browser-file change from R235 is the focus fix, so the
  R235 Q7, Q8, Q9 and switch results stand.
