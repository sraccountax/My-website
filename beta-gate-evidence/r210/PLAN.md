# Tegh: plan for country, currency, reporting, de-duplication, inventory and architecture

Status: working plan, 17 Dec 2026. Base: R209 (Tegh 5.9.9, build 5990, Schema 46).

## 1. What the code looks like today (measured, not assumed)

| Area | Today | Why it matters |
|---|---|---|
| Client | One 2.1 MB script (`tegh-portal-v5990.js`, about 740 functions) loaded on every page. There are 31 stylesheets (2.4 MB), and 19 of them load on every page, plus a 330 KB theme override layer. | Slow first load and slow navigation. A fix in one screen can break another. Styles fight each other, which is why the colour work took several releases. |
| Server | 113 PHP files (57,000 lines) and 117 hand-written routes in `index.php`. Schema changes sit in a 3,000-line `migrations.php` plus release-named files (`*_r184.php`, `*_v5980.php`). | Features are named after the release that added them, not after the domain. The same rule (company scope, period locks, totals) is written several times. |
| Data | About 190 tables. Customer `invoices` and vendor `bills` are separate tables with parallel columns. Credit and debit notes already share `accounting_notes`. Payments already share `party_payments`. | AR and AP are two copies of one document model. Every report has to read both copies. |
| Currency | Each company has one home currency (`companies.currency`). Invoices and bills store a transaction currency, a rate and foreign amounts. Journal lines store **home currency only**. R181 "Worldwide currencies" (any home currency outside Canada) exists, but only for accounts given that entitlement. | A report can't show transaction currency per line, because the ledger doesn't keep it. |
| Country / edition | The edition (Canada or India) is chosen on the **sign-in screen** and stored on the session. Every company request checks the company's edition against the session's, and refuses on a mismatch. | **This is the likely cause of the "could not load" errors:** a browser tab keeps a company from one edition while the session is in the other, so every company page fails at once. It also makes the sign-in screen confusing. |
| Reports | About 29 reports, each with its own loader. A report builder (R184) exists alongside them. | The same filtering (period, document type, party, account) is written again per report. Users can't build their own reports from the same engine. |
| Products | `products_services` holds a code, name, price, tax flag and income account. There is no quantity, cost, warehouse or cost method. | There is no inventory. A sale doesn't reduce stock or post the cost of goods sold. |

## 2. Principles for every change
1. **One model, many views.** A document is a document (sale or purchase; invoice, credit or debit note). A report is a query, not a program. Menus are saved filters.
2. **Ledger first.** Every amount posts through one journal path that records both the transaction currency and the home currency. Reports read the ledger, not the screens.
3. **Country is a property of the company.** It switches tax packs, return screens, payroll and wording on or off. Users never see "editions"; an unsupported country simply has no statutory pack, and its users still have tax codes, reports and everything else.
4. **Never lose or rewrite history.** Every change is additive and migrates forward. Existing companies keep their data, their currency and their totals. Each phase is proven on the test server before release.
5. **Measured quality.** Each phase ships with automated tests, the full regression run and the all-modes screen sweep, and is staged before production.

## 3. Phases

### R210: stability, country per company, currency (this release)
- **Loading error:** remove the cause. The company decides the edition, so the session no longer carries one. Also, when a company request fails, show the real reason and a "switch company" action instead of a generic error.
- **Country at company creation:**
  - Canada gives the Canadian pack.
  - India gives the Indian pack.
  - Any other country gives the general pack: tax codes, reports, documents and banking, with no statutory return or payroll screens.
  - The sign-in screen loses the Canada/India choice. Users see the right version per company and can hold companies in different countries under one sign-in.
- **Home currency:**
  - chosen from all world currencies when the company is created;
  - locked from then on;
  - defaults to the country's currency.
  - *Decided:* Canadian companies keep CAD as the home currency, because GST/HST returns and CRA payroll must be in CAD. All other countries choose freely.
- **Transaction currencies:**
  - add them at creation or later;
  - edit and delete them (deleting is blocked while any document uses the currency; deactivating is offered instead);
  - keep dated exchange rates.

### R211: ledger in two currencies
- Journal lines gain a transaction currency, a transaction amount and a rate. Every new posting fills them; existing lines are back-filled from their source documents, with home-currency documents getting rate 1.
- Realized and unrealized FX gain and loss are revalued from those fields.

### R212: one report engine; every report and menu runs on it
- **One query layer:** period → source type (AR, AP, GL, journal, bank, payroll, inventory) → filters (party, account, product, currency, status, tag) → grouping → columns.
- **Every existing report becomes a saved definition** on this engine. Download (CSV, XLSX, PDF) uses the same output.
- **Every on-screen and downloaded report** shows the transaction currency, the transaction amount, the rate, the home currency and the home amount, with totals per currency and in home currency.
- **User-built reports:** pick the period, sources, filters and columns; save and share; schedule later.

### R213: one document model for AR and AP
- Sales and purchases (invoice and bill, credit and debit notes) move onto one document and line model with a direction flag. One editor, one register, one approval and posting path, one import.
- The existing tables stay readable through views until every reader has moved. Nothing is deleted.

### R214–R215: inventory (full module, optional per company)
- **Setup at company creation or later:**
  - inventory off: products work as today (simple items);
  - inventory on: stocked items, locations, units of measure, reorder levels.
- **Cost method** (chosen when inventory is turned on; changing it later is a recorded change in accounting policy):
  - weighted average (perpetual, recalculated on every receipt);
  - FIFO (cost layers, the oldest consumed first);
  - LIFO (cost layers, the newest consumed first). *Decided: included.* It is offered only where the company's framework allows it: US GAAP (ASC 330). IFRS (IAS 2), ASPE 3031 (Canada) and Ind AS 2 / AS 2 (India) prohibit LIFO. For those companies the option is shown as unavailable, with the reason, and the server refuses it. A US company that uses LIFO for tax must also use it in its financial statements (the LIFO conformity rule), so the choice is recorded with the framework. LIFO companies get a LIFO reserve report (the difference from FIFO), because lenders and US GAAP disclosure need it.
  - Specific identification stays out of the first release, as recommended.
- **Automatic movements:**
  - a vendor bill receives stock at cost;
  - a customer invoice issues stock and posts cost of goods sold against inventory;
  - credit and debit notes reverse the movement;
  - transfers between locations and adjustments (damage, shrinkage, samples) are recorded with a reason code.
- **Two roles:**
  - *Inventory keeper:* item codes, counts, cycle counts, transfers. They see quantities, never costs or the ledger.
  - *Accounting:* cost method, valuation, count variances posted to the ledger, lower-of-cost-and-net-realisable-value write-downs, and period close.
- **Reports** (through the R212 engine): stock on hand by location, valuation, movement history, count sheets and variances, COGS by item or customer, slow-moving and reorder lists, and gross margin.
- **Standards followed:**
  - IAS 2 and ASPE Section 3031 (Canada), and ASC 330 (US): inventory is measured at the lower of cost and net realisable value, and is written down when value falls;
  - cost formulas must be applied consistently and disclosed;
  - perpetual records are reconciled to physical counts at least once a year (cycle counts in between);
  - count variances and write-downs are expensed in the period they occur.

### R216 onward: architecture to a "large-vendor" standard, done gradually without a rewrite
- **Client:** split the 2.1 MB script into a small shell and per-module bundles loaded on demand, with one shared data layer (cache, company scope, retry) and one component kit. Styles move to design tokens plus one stylesheet per module; the 19 legacy sheets and the override layer are retired module by module.
- **Server:** a route table plus domain services (documents, ledger, reports, inventory, tax, payroll) with one company-scope and permission guard, numbered forward-only migrations, and typed inputs and outputs.
- **Quality:** a unit-test suite per domain, contract tests per route, the end-to-end regression run and the all-modes screen sweep on every release, and performance budgets (first load under 1.5 s, navigation under 300 ms on a mid-range laptop).

## 4. Risks and how they're handled
- **Accounting integrity:** every phase reconciles totals before and after migration (trial balance per company, per period and per currency) on a copy of real-shaped data before any release.
- **Production data:** additive migrations only, with a backup taken first and a rehearsed rollback. Nothing touches IONOS without your separate approval.
- **Scope:** inventory and the report engine are each several weeks of work. They ship in stages behind a per-company switch, so the rest of Tegh keeps working while they mature.

## 5. Decisions (answered 18 Dec 2026)
1. Canada's home currency: locked at CAD.
2. Inventory cost methods: weighted average and FIFO, plus LIFO where the framework allows it (US GAAP). No specific identification in the first release.
3. Phase order after R210: report engine first (R211 ledger currency fields, R212 report engine), then the AR/AP document model, then inventory.
