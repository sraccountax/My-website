# Stage 5: Client Dashboard Demo in the viewer's country

29 Dec 2026, IST. Evidence comes from source review, a portal unit test and screenshots on the local gate server (R239 with the R240 portal swapped in). Nothing was checked on IONOS.

## What changed
- The demo (Settings › Client Dashboard Demo, platform owner) used to always show a Canadian sample: CAD and "GST/HST you owe".
- **Default country:** it now opens in the **viewer's country**, chosen in this order:
  1. the country of the company they have open;
  2. otherwise the browser's region;
  3. otherwise Canada.
- **Country choice:** a **Country** menu lets the presenter switch between Canada (CAD), India (INR), United Kingdom (GBP), United States (USD), Australia (AUD) and Eurozone (EUR). Any euro country maps to Eurozone.
- **What changes per country:**
  - the currency on every figure and bank account;
  - amounts scaled to read naturally (India × 60, for example) and rounded to whole units;
  - the sales-tax card ("GST you owe", "VAT you owe", "Sales tax you owe");
  - the company's legal suffix (Pvt Ltd, Ltd, LLC, Pty Ltd);
  - made-up local customer and supplier names.
- **Totals stay consistent with their parts:**
  - bank = accounts;
  - receivables = ageing buckets;
  - profit = income − expenses = last trend point;
  - expense items add up to the total;
  - the lowest forecast week is recomputed.
- The demo still never calls the server for figures and never opens or changes a company. The Canadian sample is returned exactly as before.

## Tests
- **`tests/demo-country.test.mjs` (CI):** 73 checks over 5 countries, covering every consistency rule above plus the default-country order.
  - **Mutation-tested:** item amounts not scaled (5 failures), tax wording not changed (5), wrong lowest week (10), browser region ignored (3).
- **Screens (demo/demo-0-1440.png, demo-0-390.png India; demo-1-1440.png Germany → Eurozone; demo-2-1440.png Canada):**
  - correct country, currency and tax wording;
  - no script errors, and no horizontal scroll at 390 px.

## Found while checking: V-77 (existing bug, fixed separately in R241)
The new dashboard (`assets/tegh-dashboard-r177.js`, also used by real companies that turn it on) formats money with the fixed locale en-CA. As a result, rupees show as ₹2,892,600 instead of the Indian grouping ₹28,92,600, which the rest of the app uses for India-edition companies (`numberLocale()` = en-IN). The fix goes in its own bug-fix release, as the owner's rule requires.
