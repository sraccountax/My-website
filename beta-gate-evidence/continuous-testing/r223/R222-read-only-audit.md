# TEGH Accounting & Payroll — R222 read-only defect audit

**Release:** 5.9.9 / Build 5990 / Schema 46 / R222 Premium Payroll  
**Audit date:** 25 December 2026  
**Disposition:** **Not ready for unattended payroll or production accounting posting.**  
**Change control:** No source, ZIP, schema or production data was modified. This is a defect register, not a repaired release.

## Executive summary

The release adds a substantial new worldwide payroll engine. Its screens and accounting integrations are not consistently connected to the historical payroll, reporting, permissions, reconciliation and country-specific chart of accounts. Several findings could lead to underpayments, overpayments, incorrect GL classifications, misleading registers or unauthorized access to a suspended feature.

The register contains **32 distinct findings: 9 P0 (release blockers), 15 P1 (high priority), 8 P2 (medium priority)**. These are source-traced or executable logic findings, not 32 independently reproduced production incidents. Severity reflects potential business impact, not observed financial loss.

### Evidence and scope

- **E** — executable test of the actual extracted front-end calculation logic, run with synthetic data in Node.
- **S** — directly traceable source behavior; reproduction steps should be executed against disposable PHP/MySQL staging to verify the full transaction and interface.
- **V** — visual/browser validation required; do not treat as an observed screenshot defect.

| Test | Actual result |
|---|---|
| Uploaded ZIP SHA-256 | Matches supplied SHA-256: 5179952a4b3e283361e89a4a6da42e3a9a001875f5393922326c24790668f476 |
| Internal FILE-MANIFEST.sha256 | All 508 listed files matched |
| Top-level assets JavaScript syntax | 52/52 pass (module parser) |
| PHP lexical delimiter scan | 123/123 pass (includes config.example.php; not PHP lint) |
| Packaged R217 order mock | 5/5 pass: order check, fractional quantities, duplicate submit/approval feedback, refresh failure feedback, stock keeper rendering |
| Packaged integer-allocation model | 25,005/25,005 matched reference; 3/3 inventory-void delta scenarios |
| Root HTML basic checks | 23 pages; no duplicate IDs or missing root-relative asset references found |
| Independent R222 payroll logic tests | 5 pass / 4 fail (see below) |
| Rendered authenticated UI, PHP/MySQL posting, upgrades, restore, reconciliation | **Not run** — PHP/MySQL absent; local Chromium launcher exists but its executable is missing. Playwright launch failed. No live IONOS access was used. |

The ZIP's own R222-CHANGES.md reports 784 passing checks and five pre-existing failing test IDs. Those are **release-author-reported results**, not independently reproduced in this audit. Tests introduced here did not modify application source.

## P0 — release blockers (9)

| ID | Screen / area | Defect, reproduction and expected result | Source evidence |
|---|---|---|---|
| P0-01 | Pay Runs — Repeat last | Add employee B after a prior weekly run for employee A; change A to monthly; create the next weekly run using the default Repeat last option. The repeat branch iterates only the previous run's people and checks active status, not current pay frequency. New hire B can be omitted and A can be included at the wrong frequency. Expected: select all eligible employees as of the run date, reconcile the previous roster and frequency. | S: api/world_payroll_r220.php:646–665; assets/tegh-portal-v5990.js:4227,4233 |
| P0-02 | Pay Runs — repeat variable pay | In one run override regular pay, add a one-off bonus and edit hourly hours; create the subsequent run using Repeat last. Prior fixed lines and overrides are retained, prior hours reused, and the employee's updated structure is not loaded into the repeat branch. A one-time bonus or old salary override may be paid again; revised fixed allowances may be ignored. Expected: recalculate recurring pay from effective employee structure, and explicitly opt in to carry one-off items. | S: api/world_payroll_r220.php:648–658 |
| P0-03 | Salary Structures / GL — effective accounts | Create a December draft mapped to expense account A; schedule a component change to B effective January. Post December. Creation/edit use a historical component version; posting loads latest components, not the period-end version, and uses their accounts. Expected: December posts to A, January to B, historical mapping retained. | S: api/world_payroll_r220.php:598,643,690–712 |
| P0-04 | Payroll Registers — truncated YTD | Create 65 runs within the same calendar year across weekly and biweekly employees, all posted/paid. Register sums only the 60 runs delivered by workspace. Expected: all 65 runs included in YTD, independent of run-list pagination. No warning or pagination exists. | S: api/world_payroll_r220.php:432,452; assets/tegh-portal-v5990.js:4277–4280 |
| P0-05 | Reports — legacy payroll register | Post a world payroll run, then open Reports > Pay Run Register and the professional payroll run/detail outputs. The Reports menu invokes old payroll manager; report SQL reads payroll_runs/payroll_run_items rather than world_pay_runs. New posted runs can be absent from authoritative reports. Expected: unify the old and new data sources, with clearly identified historical periods. | S: assets/tegh-portal-v5990.js:1187,7278; api/report_loaders_v5980.php:284–294; api/report_output_v5980.php:45–47 |
| P0-06 | Pay Runs — bank payment currency | In a CAD company select a USD bank account to record CAD 1,000 net pay. Workspace supplies all active bank accounts; payment fetches only ledger ID and posts home-currency net amount without conversion/type checks. Expected: enforce same currency and genuine bank account or support explicit FX amounts/rates. Otherwise foreign bank balances may be wrong. | S: api/world_payroll_r220.php:452,719–731; assets/tegh-portal-v5990.js:4254 |
| P0-07 | Inventory — India COGS mapping | Enable Inventory in a new India company and sell stock. Default COGS uses code 6000; India default chart defines 6000 as Salaries and Wages. Account creation reuses code without checking its name, type or purpose. Expected: use a country-aware dedicated COGS account and validate account roles. | S: api/edition_in1.php:206; api/inventory_api_r214.php:162–164; api/inventory_r214.php:191–199 |
| P0-08 | Payroll access / entitlements | Suspend module.payroll for a role with payroll.view. Test direct world-payroll/workspace and mutation routes in staging. The route entitlement map covers payroll and payroll-tax-agent, not world-payroll; role/CSRF gates do not substitute for the suspended-feature gate. Expected: consistently enforce entitlement on all new endpoints (read/write policy as configured). | S: api/entitlements_v5610.php:699–717; api/world_payroll_r220.php:472–482; api/index.php:304 |
| P0-09 | Payroll reversal / bank reconciliation | Record a payroll payment, match its journal to an imported bank transaction, then reverse the run. New reversal builds inverse journals but omits the reconciliation unmatch guard employed by legacy payroll. Expected: reject reversal until matched/reconciled payment is properly unlinked or reversed using a controlled workflow. | S: api/world_payroll_r220.php:738–755; api/payroll.php:1110; api/accounting.php:367–373 |

## P1 — high priority (15)

| ID | Screen / area | Defect, reproduction and expected result | Source evidence |
|---|---|---|---|
| P1-01 | Pay Runs — numbers | Create PAY-0001 and PAY-0002; delete first draft; create a non-overlapping run. New numbering uses COUNT+1, producing PAY-0002 again against a unique key. Expected: monotonic or safely allocated sequence unaffected by deletion. | S: api/world_payroll_r220.php:61,679–681,758–764 |
| P1-02 | Salary Structures — inactive regular pay | Deactivate Regular pay, then preview/run employee pay. The client regular lookup does not filter active components; backend creation passes all dated components to compute and can automatically reinsert inactive regular pay. Expected: either prevent inappropriate deactivation or exclude inactive components consistently. | E/S: assets/tegh-portal-v5990.js:4103–4107; api/world_payroll_r220.php:323–325,643,665 |
| P1-03 | Salary Structures — changing calculation | Give employee a 10% deduction, then change component to fixed. Existing structure retains old percent method; client recalculation sees no percent base and returns zero, and PHP's conversion to fixed uses absent amount as zero. Conversely fixed-to-percent may retain fixed values. Expected: explicit migration/review of affected employee structures; no silent loss. | E/S: assets/tegh-portal-v5990.js:4106–4111,4176; api/world_payroll_r220.php:319–321 |
| P1-04 | Pay Runs — repeat future period | Create a future run, then enter a historically earlier non-overlapping period and choose Repeat last. SQL orders all live runs by period_end descending without restricting to earlier periods; future pay details can be copied backward. Expected: select a prior run ending before the new start. | S: api/world_payroll_r220.php:648–651 |
| P1-05 | Pay Runs — frequency change overlap | A person is paid weekly, then changed to monthly effective mid-period. Two live runs can cover overlapping dates because overlap guard only compares frequency, not employee IDs or pay coverage. Expected: employee-level overlapping pay coverage detection and approved exceptions. | S: api/world_payroll_r220.php:646–665,675–678 |
| P1-06 | Payroll Register / payslips — historical tax classification | Post a taxable allowance then schedule it as non-taxable or rename it. Earlier register and payslip are recalculated/displayed using current component names/taxable flags rather than original snapshot. Expected: immutable historical labels, taxable earnings and classification for posted payroll. | S: api/world_payroll_r220.php:395–402,431,452; assets/tegh-portal-v5990.js:4098,4101,4115,4277–4278 |
| P1-07 | Add employee — default hire/pay start | Create an employee in December when books started January 1. Form prepopulates Pay starts on with booksStart rather than today/hire date. An unnoticed default admits the new employee into earlier payroll periods. Expected: explicit hire/effective date; obvious confirmation if backdating. | S: assets/tegh-portal-v5990.js:4186; api/world_payroll_r220.php:463,647 |
| P1-08 | Employee / Component history — effective dates | Existing-record API writes without effectiveFrom can skip required-date and chronology checks if requireEffectiveDate is absent; the fallback returns today before checking latest future-dated version. Expected: mandatory server-side validation even when client omits flag. | S: api/world_payroll_r220.php:457–469,510,557 |
| P1-09 | History — same-day versions | Save two changes with same effective date within a second. Retrieval sorts by effective date, second-resolution created_at and random ID. Later committed version can sort before earlier one, yielding non-deterministic applied value. Expected: monotonic version or accurate deterministic order. | S: api/world_payroll_r220.php:62–74,152–165; api/bootstrap.php:349–352 |
| P1-10 | Inventory — new product partial commit | Add a tracked product but set invalid reorder level or simulate second-request failure. First portal/products call creates product, second inventory/items fails and shows Not saved; screen is not refreshed after partial success. Expected: atomic creation/tracking or clearly report already-created product and offer retry tracking, not duplicate creation. | S: assets/tegh-inventory-r214.js:11,72–79; api/inventory_api_r214.php:186–205 |
| P1-11 | Inventory Settings — partial framework save | Check US GAAP and attempt inventory setting change disallowed by current stock or cash basis. Company reporting framework is updated and audit logged BEFORE later validations/transaction, so failed inventory settings can still change the company framework. Expected: validations first and atomic update. | S: api/inventory_api_r214.php:134–159 |
| P1-12 | Navigation — Payroll pages route/cache | Open Payroll Set-up then Salary Structures, click Back or refresh the hash. All four views share world-payroll route, which is missing from history dispatcher. The page cache can restore an old header for a different view (form-free pages eligible). Expected: distinct canonical routes and titles; retain chosen screen on Back/Forward or refresh. | S: assets/tegh-portal-v5990.js:575–579,979–987,1051–1080,4087–4090,9906–9929 |
| P1-13 | Employee import / migration | Import employees using the existing import path or upgrade an established Canadian company. Import writes payroll_employees; world payroll reads world_pay_employees with no migration of active old employees. Earlier history link only counts old runs. Expected: migrate or provide clearly scoped import directly into new setup with reconciliation; do not silently omit staff. | S: api/data_imports.php:114,452–455; api/world_payroll_r220.php:110–116,210–229,440 |
| P1-14 | Pay Runs — payment clearing account | Post net wages to original liability A; change account availability/default mapping so lookup resolves B before payment. Payment reruns lookup rather than using the posted journal's net pay liability. Expected: clear the recorded liability from original run, not a potentially different default. | S: api/world_payroll_r220.php:699,708,729–731 |
| P1-15 | Pay Runs — repeated employee IDs | Create with a selections array containing the same employee ID twice. The structure branch loops it as supplied without de-duplication; two payroll rows are written and summed. Expected: validate unique company employee IDs before calculation. API regression case. | S: api/world_payroll_r220.php:646,660–665,406–415 |

## P2 — medium priority (8)

| ID | Screen / area | Defect, reproduction and expected result | Source evidence |
|---|---|---|---|
| P2-01 | Add employee — first preview | In empty company enter annual salary CAD 60,000 and monthly frequency before a Regular pay component exists. Preview returns zero rather than CAD 5,000; server creates regular component only during save. Expected: show correct salary preview prior to save. | E: assets/tegh-portal-v5990.js:4103–4108,4204; api/world_payroll_r220.php:562–570 |
| P2-02 | Draft grid — reset override | Type over calculated regular pay or percentage. CSS override marker is added but reset button markup is only generated from previously saved override. User cannot immediately use the advertised reset; existing reset automatically saves whole draft, including unrelated unsaved edits. Expected: instant reset button and no implicit persistence of other changes. | S: assets/tegh-portal-v5990.js:4246,4259,4265–4269 |
| P2-03 | Draft grid — hours validation | Type letters into hourly hours. Input is text/inputmode decimal; rowHours uses Number without finite/range validation and JS calculation can produce NaN. JSON serialization of NaN produces null; server treats null hours as unchanged. Expected: reject invalid hours locally and consistently; show actionable field error. | E/S: assets/tegh-portal-v5990.js:4247,4260–4268; api/world_payroll_r220.php:608–612 |
| P2-04 | Payroll Registers — reporting controls | Only current calendar year, no previous year/custom period, employee filter, print/PDF/Excel export toolbar or server-backed report result on the new register. Expected: consistent standard report controls and complete filtered records. This is a functionality gap rather than a calculation failure. | S: assets/tegh-portal-v5990.js:4275–4281 |
| P2-05 | Stocked Items — Edit | Edit opens browser prompt for reorder level only; existing unit & tracked flag are sent unchanged. No UI to change unit or stop tracking through this edit action despite backend supporting both. Expected: accessible inline/modal edit of allowed fields and clear guard for stock on hand. | S: assets/tegh-inventory-r214.js:39,81; api/inventory_api_r214.php:186–205 |
| P2-06 | Reports > Product Activity — stale instructions | Screen states Tegh does not track stock quantities or cost layers and tells user to post manual inventory journal. That contradicts Inventory module's actual capabilities and could lead to a duplicate adjustment. It also says LIFO is not allowed even for US GAAP companies that explicitly support it. Expected: context-aware distinction between activity report and native inventory, without incorrect guidance. | S: assets/tegh-portal-v5990.js:7558–7560; api/inventory_api_r214.php:134–169 |
| P2-07 | Day Book / GL — Payroll source link | Click a new world_pay_run journal source. Generic type.includes('payroll') opens old Canadian history and ignores source ID; India has Canada-only fallback. Expected: drill down to exact new run and retain originating report. | S: assets/tegh-portal-v5990.js:7659–7674; api/world_payroll_r220.php:712 |
| P2-08 | Salary Structures — new effective date | Add new component. Effective date is exposed only during edit, but creation defaults to books start rather than the intended date. A new component is technically backdated; historical payroll calculations may see a component earlier than intended. Expected: show explicit effective-from date on create. | S: assets/tegh-portal-v5990.js:4148,4166; api/world_payroll_r220.php:457–464 |

## Executed independent payroll logic tests

All executed using actual JavaScript functions extracted from the uploaded portal source, outside the UI shell; no PHP execution.

| Test | Expected | Observed | Result |
|---|---:|---:|---|
| First employee: 60,000 annual salary, monthly, no components yet | 5,000 gross | 0 gross | FAIL |
| Annual salary & 10% taxable deduction | 4,500 net | 4,500 net | PASS |
| Inactive regular component injection | 0 if excluded | 5,000 gross | FAIL |
| Old percent line with component now fixed; 500 deduction | 500 | 0 | FAIL |
| Non-numeric draft hours | Finite/validated value | Non-finite | FAIL |
| Monthly 1–15 December | Rejected | Rejected | PASS |
| January 31 monthly edge | Defined end Feb 27 | Feb 27 | PASS (per implementation) |
| Leap-year semi-monthly | Feb 29 | Feb 29 | PASS |
| Override regular to 6,000 with 10% deduction | 5,400 net | 5,400 net | PASS |

## R222 release author reported pre-existing failures

R222-CHANGES.md lists **DI-SCAN, DD-01, RT-04, BT-05, UI-01** as remaining failures. Keep these open and obtain the original case specifications, fixtures, logs and screenshots. DI-SCAN was described in earlier release notes as an OCR/browser environment problem; this audit could not independently verify its cause or the other IDs. Do not mark any of these resolved on the strength of the release summary alone.

## Visual and functional staging retest queue (not claimed defects)

| Area | Retest |
|---|---|
| Sign-in / onboarding | Fresh install and upgrade; account creation, MFA, password reset, sign-out, opening overlay, no white flash, first company, guided mode, permission and entitlement changes. |
| Shell and menus | Top and side navigation, profile/sign-out dropdown, menu clipping on final rows, keyboard/focus/escape, back/forward, deep links, company switching, dark/light, desktop/tablet/mobile. |
| Payroll UI | Check 390/768/1280/1920 widths; wide run grid with 20 components and 130 employees, sticky identifiers and totals, horizontal/vertical scrollbar drag, truncation, hover/focus, error text, no duplicate tab strips. Test all 32 cases. |
| Banking | Import PDF/Excel/CSV, queue selection/advance, duplicate upload, transfers direction, categorization/preview/commit, matching/unmatching, reconciliation, locked periods and reversal. |
| Receivables / Payables | New invoices/bills, credit/debit notes, allocations/partial payments, void/reverse, taxable/foreign-currency items, preview/print/export, approval roles, duplicate submissions and clipping. |
| General Ledger / Day Book | Posting, periods, source drilldown, voucher sequencing, account ledger, balanced entries, currency columns, reports and exports reconcile to GL. |
| Inventory and Orders | Country COA mappings; zero/negative quantities; partial product save; count, transfer, adjustment, valuation, FIFO/weighted average; order partial receive/ship/invoice, returns and reversals. |
| Reports / Advanced | Fiscal periods, previous years, totals/export agreement, filters, tax labels per country, reporting framework, consolidated read-only, month-end checks and fixed assets. |
| Documents / OCR / Settings | OCR scan and extraction; responsive modals; backups and restore of the new payroll history; financial data access by role; operational recovery and interrupted migrations. |

## Additional boundaries and release decision

- Payroll is described as a user-entered rate/amount engine, not automatic country-specific statutory payroll. Validate Canadian CPP/CPP2/EI, income tax, remittances and year-end slips and India-specific requirements separately before using it for actual payroll.
- The supplied package uses first-request payroll CREATE/ALTER. Test an R221 upgrade with limited DB permissions, interrupted DDL and restore before deployment. This is a documented environmental requirement, not a claimed observed migration failure.
- P0 findings are reasons to hold production payroll deployment. P1 defects should be addressed before broad beta. P2 should be included in subsequent UI/functional passes.
- No tests were executed against users' live books. No fix was applied.
