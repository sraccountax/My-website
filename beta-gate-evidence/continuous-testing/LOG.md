# Continuous testing log

Plan: a random-user tester (`tools/monkey.mjs`) runs every 6 hours for 7 days (21 to 28 December 2026) on the test server with synthetic data. Each round covers 6 configurations:

| Role | Mode | Theme | Screen |
| --- | --- | --- | --- |
| owner | full | light | 1440 |
| owner | guided | dark | 390 (phone) |
| editor | full | dark | 768 (tablet) |
| viewer | full | light | 1920 |
| stock keeper | full | light | 1440 |
| admin | guided | light | 1366 |

**Checks after every step:**
- no server error (5xx) and no browser error;
- no stuck or blank screen;
- no broken text ("undefined", "NaN");
- no other company's data on screen;
- no successful write by a viewer.

**Checks every 40 steps:**
- debits = credits;
- the document posting check, the order check and the inventory check.

**Fixes** go into R218, which builds on R217. Each fix gets a reproduction in `tools/regress.mjs` that fails without the fix and passes with it.

## Round 0 — trial (21 Dec)
- **MR-01 (fixed):** on a report, changing the dates without applying them, then opening a column filter, export, choose-columns or Day Book view menu, threw an uncaught error. The user saw nothing.
  - **Fix:** those actions now show "Apply the date/search filters…".
  - **Second issue found while fixing it:** this module's error messages went only to a screen-reader-only status line. They now also appear as a visible message (`tegh-registers-r23.js`; `TeghPortal.toast` is exposed for add-on modules).

## Round 1 — 21 Dec, 6 configurations, 1,600 steps
| Configuration | Steps | Result |
| --- | --- | --- |
| owner, full, light, 1440 | 276 | no findings |
| owner, guided, dark, 390 | 267 | **MR-02** (below) |
| editor, full, dark, 768 | 273 | no findings |
| viewer, full, light, 1920 | 281 | tester noise only (see below) |
| stock keeper, full, light, 1440 | 261 | tester noise only (company switcher) |
| admin, guided, light, 1366 | crashed in sign-in | tester bug: its safety net blocked the normal sign-in step; fixed, re-run 32 steps clean |

- **MR-02 (fixed):** the Create menu was open while the screen crossed between phone and desktop layouts. Its panel had been moved into the overlay layer, so the refresh crashed with "Cannot set properties of null (setting 'innerHTML')" (`tegh-workspace-r17.js`).
  - **Fix:** keep a direct reference to the panel.
  - **Regression:** MR-02 fails without the fix and passes with it.
- **Tester fixes:**
  - skip the company switcher (other companies are out of scope);
  - don't flag sign-in calls as viewer writes;
  - decode URLs before the safety-net and permission checks;
  - count only on-screen elements as "stuck loading";
  - record stack traces for browser errors.
- **Accounting:** the ledger and the posting, order and inventory checks stayed clean in every configuration (checked every 40 steps).

## Round 2 — 22 Dec 00:01 UTC, 6 configurations, 1,610 steps, plus persona journeys
| Configuration | Steps | Result |
| --- | --- | --- |
| owner, full, light, 1440 | 267 | no findings |
| owner, guided, dark, 390 | 263 | no findings |
| editor, full, dark, 768 | 276 | no findings |
| viewer, full, light, 1920 | 257 | tester noise: `command-centre/resolve` is a command search that returns `committed: false`; now allowlisted |
| stock keeper, full, light, 1440 | 275 | no findings |
| admin, guided, light, 1366 | 272 | no findings |

- **Regressions:** MR-01 and MR-02 pass.
- **Persona journeys** (new; each round, fresh synthetic companies, hand-worked figures):

| Persona | Checks | Result |
| --- | --- | --- |
| contractor and bookkeeper (e2e W1–W18) | 53 | 53/53 |
| guided owner | 23 | 23/23 |
| shop (orders, accounting) | 19 | 19/19 |
| shop (order screens) | 8 | 7/8, then 8/8 |

- **Shop screens UI-06:** the colour-contrast check ran while a toast's entrance animation was still running. Measured on its own, every toast type is high contrast in light and dark. The test now waits for animations to finish; 8/8 on two re-runs.

## Round 3 — 22 Dec 06:01 UTC, 6 configurations, 1,619 steps, plus persona journeys
**Random-user tester:** owner/full and viewer reported "stuck loading" on Profit and Loss (MR-03). The other four configurations had no findings. MR-01 and MR-02 pass.

- **MR-03 (fixed, accessibility):** Profit and Loss with From after To (or an empty To), then Run Report. The report correctly said "From must not be after To.", but the report area stayed marked `aria-busy="true"` for good, so screen readers announced it as loading forever. The same happened whenever the filters changed.
  - **Fix:** clear the busy state while the report waits for new filters (`tegh-professional-output-v5990.js`).
  - **Regression:** MR-03 fails without the fix and passes with it.
- **MR-04 (fixed, duplicate-posting risk; found by the bookkeeper persona):**
  - **What happened:** a customer e-transfer cleared the bank on 1 Oct, and the receipt was recorded the next day with that day's date. Match and Post then offered nothing for the bank line. The "already recorded" link only appears when the payment is dated on or before the bank line, and the server refuses the link otherwise. So the user was free to post the same money a second time.
  - **Fix:** the server rule stays, because a bank line cannot clear a payment dated after it and accounting behaviour is unchanged. Match and Post now shows "Recorded already?": the matching payment(s) within 31 days, and what to do (don't post the line; re-date the payment on or before the bank date, then link).
  - **Regression:** MR-04 fails without the fix and passes with it.
  - **Persona:** the journey now enters the payment with the date the money moved (1 Oct), as a careful bookkeeper would; 53/53.
- **Personas this round:**

| Persona | Checks | Result |
| --- | --- | --- |
| contractor and bookkeeper | 47 | 47/47 except W11-01/W12-01 (above), then 53/53 |
| guided owner | 23 | 23/23 |
| shop (orders) | 19 | 19/19 |
| shop (order screens) | 8 | 8/8 |

## Change requested by the owner (22 Dec): Inventory as its own module
- **Placement:** Inventory is now a module in the sidebar and the top bar, after Payables, in Full and Guided mode. It was previously one item under Advanced Accounting, which no longer lists it.
  - **Icon:** a box.
  - **Top bar:** at 1440 px it sits in the "More" menu with the other modules that don't fit; at 1920 px it shows directly.
  - **Workspace page:** its own page with descriptions.
- **Activity:**
  - Stocked Items, Stock Counts, Stock Transfers, Stock Adjustments, Inventory Write-downs;
  - Purchase Orders, Sales Orders;
  - Inventory Settings.
- **Reports:** Inventory Valuation, Stock Movement History, Cost of Goods Sold and Gross Margin, Stock Movements Log, Product Activity.
- **Who sees what:**
  - Owner and admin: all 13 items.
  - Editor: stock items, counts, transfers, orders and Product Activity.
  - Stock keeper: stock items, counts, transfers and orders.
  - Viewer: no Inventory module (viewers have no inventory access).
  - Guided mode uses plain labels ("Count Stock", "Stock Value", …).
- **Bug found and fixed on the way (since R214):** two functions shared the name `openInventoryReport`, and the Product Activity one silently replaced the other. So "Inventory Valuation", "Inventory Movement History" and "Cost of Goods Sold and Gross Margin" in the Reports catalogue opened Product Activity. Product Activity now has its own function; each report opens its own page (NAV-02).
- **Checks:**
  - **New suite `90-r218-inventory-nav`, 8/8:** owner list and every item opening the right page; admin, editor, stock keeper and viewer visibility; Guided mode; top bar through More.
  - **Sidebar suite `42-r167`:** 8/8, so the submenu height budget still holds.
  - **Inventory workspace page:** renders at 1440 light and 390 dark with no sideways scroll and no errors.
  - The navigation suite now runs every round.

## Round 4 — 22 Dec, 09:3x UTC (after the Inventory module change)

- **Random tester:** 1,620 steps over 6 configs. No findings (0 server errors, page errors, console errors, stuck loading, leaks or viewer writes; all reconciliation checks balanced).
- **Regressions:** MR-01..MR-04 all pass.
- **Personas:** 53/53, 23/23, 19/19, 8/8, and the new inventory menu 8/8.
- **R218 package built:**
  - cache token `5990-r218-continuous`;
  - manifests R217→R218;
  - R218-CHANGES.md;
  - 504 files.
- Full gate started.
- **Full gate r218:** 1,355 pass, 13 info, 5 fail.
  - The 5 failures are the same as R216 and R217 (DI-SCAN, DD-01, RT-04, BT-05, r200 UI-01), so none are new.
  - FILE-MANIFEST 503/503 OK.
- **Package:** Tegh-5_9_9-Build-5990-Schema-46-R218-Continuous-Testing.zip, SHA-256 174371de…8b99, in downloads/.

## Round 5 — 22 Dec, 12:01 UTC (on the R218 package)

- Services were down after a container restart and were restarted.
- **Random tester:** 1,612 steps over 6 configs, no findings.
- **Regressions:** MR-01..04 pass.
- **Personas:** 53/23/19/8/8, all pass.
