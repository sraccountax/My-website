# Stage 5: tax rates that take effect on a future date

29 Dec 2026, IST. Evidence comes from source review, unit tests and the local gate server (the R239 install with the R240 api and portal files swapped in between rounds). Nothing was checked on IONOS.

## What a user can do
- In **Settings › Tax codes**, editing a code now shows a **Rate changes** card.
  - **Schedule:** choose a start date after today and the new rate of each tax in the code, for example ON HST 13% → 15% from 1 Apr 2027.
  - **Cancel:** a change that hasn't started yet can be cancelled.
  - **History:** a change that is already in effect stays as history.
- The tax-code list shows upcoming changes under each code ("From 2027-04-01: HST 15%").
- A document uses the rates in effect **on its own date**:
  - **Covered:** invoices (issue date), vendor invoices (bill date), expenses, credit and debit notes, bank postings (transaction date) and recurring invoices (run date).
  - **Elsewhere:** other lookups use today's date.
- **Saved documents keep the tax they were saved with.** Each document already stores its tax rows, so posted history never changes.
- **Editing a rate** in the tax-code form changes the rate **in effect today**:
  - If a dated change is already in effect, that change takes the new rate, and the original rate stays for documents dated earlier.
  - With no dated changes, editing works exactly as before.

## How it is stored
- **New table:** `tax_code_rate_changes`, holding company, tax code, tax name, rate and start date.
  - Changes are keyed by tax name because components are re-created on every save.
  - Removing a tax from a code removes its changes.
- **Install and upgrade:** a registered step (`tegh_tax_rate_changes_schema`, so there are now 37 steps).
  - Until the upgrade runs, scheduling answers 503 and asks for it, and lookups work as before.
- **Coverage:** included in backup export and restore, and in company deletion.
- **Audit events:** `tax_code.rate_scheduled` and `tax_code.rate_unscheduled`.

## Tests
| Test | Where | Result |
|---|---|---|
| `server/tests/tax-rate-changes.test.php` | unit (CI) | 21 checks: the change applies on its date, not the day after; a later change replaces only its own tax; case-insensitive names; totals; grouping; tax on either side of the change; 2,000 random schedules = brute force. **Mutation-tested:** `<=`→`<` (6 failures), case-sensitive names (9), stale total (1). |
| `server/tests/runtime-schema-registry.test.php` | unit (CI) | registry size 37, every DDL function registered |
| `q12-tax-dates.mjs` TD-01…TD-09 | gate API, new synthetic company | 9/9 PASS (see taxdates/taxdate.json) |

The gate checks are:
- **TD-01:** schedule a change, which is listed as scheduled while today's rate is unchanged.
- **TD-02:** once the date arrives, the day before is 13% ($1,130.00) and the date itself and today are 15% ($1,150.00). Invoices can't be future-dated, so arrival is simulated by moving the change into the past.
- **TD-03:** $150.00 posts to 2100, the document saves the 15% row and the ledger balances.
- **TD-04:** a date of today or earlier, an unknown tax, a rate over 50% and a duplicate tax are each refused with 422.
- **TD-05:** another company can't schedule or cancel the change (404).
- **TD-06:** cancel works once, and a second cancel gets 404.
- **TD-07:** vendor invoices before, on and after a change in effect use 13%, 14% and 15%.
- **TD-08:** editing today's rate changes only the latest change in effect. The original 13% still applies to earlier dates, and a past change can't be cancelled.
- **TD-09:** the backup contains the changes, a restore brings both back, and the audit records schedule and cancel.

## Screens (taxdates/taxui-1440.png, taxui-390.png)
- Desktop and phone have no script errors, no horizontal scroll and a label on every input.
- **Fix made during the check:** the app's generic form helper added a "Cancel" button that would have left the page. The form now has its own **Clear** (reset) button.
- **Phone cards:** history rows say "Kept as history" instead of an empty actions label.
