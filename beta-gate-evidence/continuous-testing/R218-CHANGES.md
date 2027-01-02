# Tegh 5.9.9 — Build 5990 / Schema 46 — R218 continuous-testing candidate

**Date:** 22 December 2026. **Baseline:** R217 Audit Fixes. Release status: **staging acceptance required; not production approved**. No schema or data change; browser assets only. Cache token `5990-r218-continuous`.

## What changed

| ID | Area | Finding and change |
|---|---|---|
| MR-01 | Registers | Column, filter, export and Day Book view buttons on a report whose dates were edited but not applied did nothing visible. They now show a toast and status line: "Apply the date/search filters before exporting or using row actions." |
| MR-02 | Create menu | The "+ Create" menu went empty after the window crossed between the phone and desktop layouts while it was open. The menu keeps its panel and re-renders its catalogue. |
| MR-03 | Profit and Loss | Running with From after To showed the validation message but left the report marked busy (screen readers announced loading indefinitely). The busy state is cleared. |
| MR-04 | Bank matching | When a receipt was recorded a day or more after the bank deposit, the bank line showed no linkable payment and invited creating a new one — a duplicate-posting risk. The bank line now warns "Recorded already?" and lists same-amount payments dated up to 31 days after the bank date. The server rule (bank date on or after payment date) is unchanged. |
| R218-NAV | Navigation | Inventory is its own module in the sidebar and top bar (Full and Guided), after Payables, with **Activity** (Stocked Items, Stock Counts, Stock Transfers, Stock Adjustments, Inventory Write-downs, Purchase Orders, Sales Orders, Inventory Settings) and **Reports** (Inventory Valuation, Stock Movement History, Cost of Goods Sold and Gross Margin, Stock Movements Log, Product Activity). Items follow role permissions (inventory.keep / inventory.account / reports.view); viewers do not see the module. Removed from Advanced accounting. |
| R218-INV | Reports | Since R214 a second `openInventoryReport()` shadowed the first, so Inventory Valuation, Movement History and COGS opened Product Activity. Product Activity is now `openProductActivityReport()`; each report opens its own page. |

Files: `assets/tegh-registers-r23.js`, `assets/tegh-workspace-r17.js`, `assets/tegh-professional-output-v5990.js`, `assets/tegh-portal-v5990.js`, `assets/tegh-inventory-r214.js`, plus the cache-token files (`app.html`, `.htaccess`, `assets/tegh-gate-v5990.js`, `assets/tegh-preflight-v5990.js`) and manifests.

## Deployment

Upload over R217 as usual. No migration. Purge any CDN/browser cache keyed on the old token if one is in front of the site.

## Verification (isolated test server, not IONOS)

- Continuous random-user testing, rounds 0–4: about 8,000 steps across owner/editor/viewer/stock keeper/admin, Full and Guided, light and dark, 390–1920 px. Checks for 5xx, page errors, console errors, stuck loading, blank screens, other-company data, viewer writes, debits = credits, order, inventory and document reconciliations.
- Regressions MR-01..MR-04: each fails on R217 and passes on R218.
- Persona suites: contractor/bookkeeper 53/53, guided owner 23/23, shop 19/19, shop UI 8/8, inventory navigation 8/8; sidebar height 42-r167 8/8.
- Full gate result is recorded with the package evidence.

Not done: acceptance on the IONOS deployment.
