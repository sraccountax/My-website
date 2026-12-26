# R223 — fixes for the R222 read-only audit (on R222)

Release 5.9.9 · Build 5990 · Schema 46 · cache token `5990-r223-audit`.

The R222 read-only audit listed 32 findings (9 P0, 15 P1, 8 P2). Each was reproduced on the R222 test server with a new regression (MR-33 to MR-64), fixed, and the same regression passes on R223. Tested on the test server only, not on IONOS.

## P0

| ID | Fixed |
|---|---|
| P0-01 | **Repeat last pay run** includes everyone who is active and paid at that frequency on the period end (new hires too) and leaves out anyone moved to another frequency. It no longer walks the previous run's roster. |
| P0-02 | Repeating a run uses each employee's pay in effect on the period end and carries over only the hours of hourly staff. One-off amounts and overrides are repeated only when "Also repeat one-off amounts and overrides" is ticked (`carryOneOffs`). |
| P0-03 | A run posts with the components, and their accounts, in effect on its period end. |
| P0-04 | **Payroll Registers** is read from the server (`world-payroll/register`) for any period, with every posted and paid run (no 60-run limit). |
| P0-05 | Reports › **Pay Run Register** opens the payroll register. The professional Pay Run Register and Pay Run Detail reports include runs of the payroll for every country, alongside earlier Canadian runs. |
| P0-06 | Net pay is paid only from an active bank account in the home currency with an active asset ledger account. Other accounts are not offered and are refused by the server (`world_payroll_bank_currency`). |
| P0-07 | Inventory accounts are chosen by purpose. An account found by its code is used only when its name and type fit, so an India company's 6000 Salaries and Wages is never cost of sales; a fitting account is used or added on the next free code (6001 Cost of Sales). Settings saved earlier that point cost of sales, adjustments or write-downs at an account for something else are moved for future postings when inventory settings are next saved (audited). |
| P0-08 | `world-payroll/*` follows the payroll module switch. With payroll suspended, nothing can be changed or run; the workspace and register stay readable. |
| P0-09 | A pay run whose posting or payment is matched in Bank Reconciliation cannot be reversed until it is unmatched (`bank_reconciliation_unmatch_required`). |

## P1

| ID | Fixed |
|---|---|
| P1-01 | Run numbers follow the highest number used, so deleting a draft never gives a number twice. |
| P1-02 | Regular pay cannot be made inactive while active employees are paid by a salary or rate. An inactive regular component is not added to pay. |
| P1-03 | A component in employees' pay cannot switch between a fixed amount and a percentage (`world_payroll_method_in_use`; add a new component instead). A stored percentage line on a component that is now fixed takes the component's usual amount, never 0. |
| P1-04 | Repeat last uses only a posted or paid run that ended before the new period starts. |
| P1-05 | An employee cannot be in two live runs covering the same days, whatever their frequencies (`world_payroll_employee_overlap`). |
| P1-06 | Each line of a run keeps its component as it was for that run: name, type, category, taxable flag and accounts. Payslips, run totals and the register use that copy, so later renames or taxable changes do not alter posted runs. |
| P1-07 | Add employee: **Pay starts on (hire date)** is empty and required; a date in the past says which pay runs will include the employee. |
| P1-08 | Every change to an existing employee or component needs its effective date, whoever sends it. |
| P1-09 | Versions have a sequence number (`world_pay_history.seq`), so changes on the same day apply in the order they were saved. |
| P1-10 | Add a product or service checks the stock fields before saving anything. If the product is saved and tracking then fails, the screen says the product exists, refreshes and points to "Track an existing product"; there is no "Not saved". |
| P1-11 | Inventory settings: a change to US GAAP is saved only after every check passes, in the same transaction as the settings. |
| P1-12 | Payroll pages have their own routes (`world-payroll-people`, `-components`, `-runs`, `-register`, `world-payroll-run:<id>`) and are not restored from the page cache; Back, Forward and refresh keep the page. |
| P1-13 | Active employees of the earlier Canadian payroll who are not in Payroll Set-up are listed with **Bring these employees into Payroll Set-up** (name, number, pay basis, frequency, rate; paid from the hire date). Employees imported with Data Import are added to Payroll Set-up too. |
| P1-14 | Recording net pay debits the net pay account the run was posted to (`world_pay_runs.net_account_id`), not a default looked up later. |
| P1-15 | A run cannot list the same employee twice (`world_payroll_employee_duplicate`). |

## P2

| ID | Fixed |
|---|---|
| P2-01 | The first employee's preview shows regular pay from the salary before a Regular pay component exists. |
| P2-02 | Draft grid: the ↺ reset appears as soon as a calculated amount is typed over. Reset puts the calculated amount back on screen without saving; Save changes or Post saves. |
| P2-03 | Draft grid: hours must be a number from 0 to 744 with up to two decimals; anything else is refused on screen and nothing is saved. |
| P2-04 | Payroll Registers: From and To dates, this or last calendar year, an employee filter, the runs in the period, **Export CSV** and **Print**. |
| P2-05 | Stocked Items › Edit opens a form for unit, reorder level and tracking. Tracking cannot stop while stock is on hand. |
| P2-06 | Product Activity explains that the Inventory module keeps stock and cost of goods sold (no separate journal for the same stock), and LIFO is offered only for US GAAP companies. |
| P2-07 | Day Book and General Ledger source links of payroll journals open that pay run. India runs open India payroll; other payroll links outside Canada open the register. |
| P2-08 | Add pay component shows **Takes effect from**. |

## Also fixed while testing R223

- Payroll default accounts: an expense account found by its code must also be named for wages or employer costs (a Canadian company with inventory has 6000 Cost of Sales). Liability codes are used as before.
- A new company is offered the Regular pay category when adding its first component.

## Files

- api: `world_payroll_r220.php`, `report_loaders_v5980.php`, `inventory_api_r214.php`, `inventory_r214.php`, `entitlements_v5610.php`, `data_imports.php`
- assets: `tegh-portal-v5990.js`, `tegh-inventory-r214.js`; `app.html`, `.htaccess`, `tegh-gate-v5990.js`, `tegh-preflight-v5990.js` (cache token)

## Database

Schema stays 46. The first payroll request after the update adds `world_pay_runs.net_account_id` and `world_pay_history.seq`, so the database user needs CREATE and ALTER rights, as for R222. Existing rows keep working: runs without a stored net pay account are paid from the liability credited by their posting journal.

## Behaviour changes to note

- The API refuses a change to an existing employee or component without `effectiveFrom`.
- `copyFrom: 'last'` no longer copies one-off amounts unless `carryOneOffs` is true.
- When both kinds of runs exist, the Pay Run Register report has Deductions, Employer Contributions and Payroll (source) columns next to the Canadian CPP/EI columns.

## Testing (test server only — not IONOS)

- Regressions MR-33 to MR-64 (33 checks, including no JavaScript errors): each fails on R222 and passes on R223.
- Payroll coverage 32/32 (after one test was updated to ask for one-off amounts when repeating), payroll journey 20/20, payroll screens 5/5, regressions MR-22, MR-29 and MR-30 pass.
- Full gate: full gate on the test server: only the known failures (DI-SCAN, DD-01, RT-04, BT-05, UI-01) plus two test updates, WR-06 (check updated for the corrected Product Activity wording; the owner sentence "Ask your accountant if you hold significant stock" restored) and IN-09 (test helper race fixed; R223 did not change document intake), both rerun and passing (R142 11/11, R152 31/31, regressions 33/33).
- MR-19 (stock keeper sidebar) fails on R222 and on R223 in the current test database; under investigation, not caused by R223.
