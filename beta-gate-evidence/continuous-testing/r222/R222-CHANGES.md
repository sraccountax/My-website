# R222 — payroll set-up, premium testing fixes (on R221)

Cache token `5990-r222-premium`. Schema stays 46.

## Reported by the owner after round 18, now fixed

| # | What was wrong | What changed |
|---|---|---|
| U1 | After **Sign in**, a white "Opening Your Workspace" screen flashed and then the workspace snapped in. | The sign-in page stays visible under the opening cover, which fades in after a short pause; the workspace fades in when ready. |
| U2 | After **Add employee**, the form stayed on the saved employee with "Save / New employee / Cancel". | Saving closes the form; **Add employee** always opens a blank **New employee** form. |
| U3 | **Payroll Set-up** did not show employees with how they are paid. | Payroll Set-up lists employees with **paid by** (yearly salary or hourly rate), **rate**, **pay frequency** (weekly, every two weeks, twice a month, monthly), gross and net per period. Regular pay = salary ÷ periods in a year, or hourly rate × hours. |
| U4 | Pay components had no category, no taxable flag and only fixed amounts; edits overwrote the record. | **Salary Structures** lists components with **type, category** (regular pay, allowance, expense reimbursement, overtime, bonus, other; income tax, statutory, benefit; employer contributions), **taxable** (an expense reimbursement is never taxable) and **calculation**: a fixed amount per pay period, or a **percentage** of another component, of gross pay or of taxable earnings (no circular references). Every change to an employee or a component has an **effective date**; earlier versions are kept (Change history, `world_pay_history`, and the audit trail). A change cannot take effect before the latest recorded change. A pay run uses the versions in effect on its period end. |
| U5 | Pay run amounts could not clearly be overridden. | A draft pay run is a grid: every amount and the hours of hourly employees can be changed. A changed regular pay or percentage is kept as an override (marked, with ↺ to go back); percentages based on it follow it. |
| U6 | Payroll and Inventory pages had a tab strip repeating the sidebar under other names. | Each sidebar item opens its own page with its own heading; the strips are gone. |
| U7 | A monthly pay run for 1–15 Dec was created. | The period must match the frequency (weekly 7 days; every two weeks 14 days; twice a month 1st–15th or 16th–last day; monthly one full month), on the screen and on the server. A run includes only employees paid at that frequency. Two live runs of the same frequency cannot cover the same days. |
| U8 | Inventory had no way to add a product or service. | **Stocked Items** has **Add a product or service** (type, name, code, sales price, unit, reorder level, track stock). |
| U9 | Tabs looked like grey browser buttons. | One quiet underline tab style for every in-page tab strip; Inventory Settings checkboxes are normal size beside their words. |

## Found by the new premium checks

- Canadian terms on non-Canadian companies: dashboard brief and to-do ("GST/HST you owe"), the GST/HST/PST Summary report entry, the Recurring tax option and PST option, Expense Register columns and totals, the inventory standards note (ASPE), Report Builder's GIFI field. Each now follows the company's country (sales tax / GST / GST/HST; IFRS IAS 2, Ind AS 2, US GAAP ASC 330 or ASPE 3031 with IFRS).
- Module cards with a placeholder description now describe their screen.
- Products and Services: **New item** disappeared after the first save; it now stays.
- Report totals are named like their column (they showed field names).
- L-30 (round 17): report tables size headings by their longest word and go compact before amounts leave the page.

## Files

api: `world_payroll_r220.php`, `backup.php` (payroll history in backups), `insights_r144.php`, `dashboard_summary_r177.php`, `report_loaders_v5980.php`, `report_builder_r184.php`.
assets: `tegh-portal-v5990.js`, `tegh-gate-v5990.js`, `tegh-inventory-r214.js`, `tegh-advanced-v5800.js`, `tegh-registers-r23.js`, `tegh-registers-r23.css`, `tegh-foundation-r22.css`, `tegh-theme-r203.css`; `app.html`, `.htaccess`, `tegh-preflight-v5990.js` (cache token).

## Database

The first payroll request creates `world_pay_history` and adds columns to `world_pay_components` and `world_pay_employees` with defaults that keep existing records as they were. This needs CREATE and ALTER on the database (as the R220 payroll tables did).

## Testing (test server only — not IONOS)

- New regressions MR-24..MR-32: each fails on R221 and passes on R222.
- New premium journeys, run every round: payroll (20 checks: components, employees one after another, raise with effective date, 1–15 Dec monthly refused, December run with overrides, posting and GL, no tab strips, inventory add product, checkbox size) and add-again (customer, vendor, product).
- New premium screen checks in the menu crawler (every round, every screen): tab strips repeating the menu, unstyled tabs and buttons, oversized checkboxes, another country's terms, placeholder card descriptions.
- Full gate on this package: 784 PASS; the only failures are the 5 known pre-existing ones (DI-SCAN, DD-01, RT-04, BT-05, UI-01). Two gate tests (BM-01, W13-03) looked for the old total labels ("TOTAL", "closing Debit"); register totals are now named like their columns ("Total (Base)", "Closing Debit"). The tests were updated and pass on rerun (beta 18/18, end-to-end 53/53).
