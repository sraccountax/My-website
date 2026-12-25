# Tegh continuous testing report

As of 25 December 2026 (IST)

Tegh has been tested every 6 hours since 21 December 2026 on a private test server with synthetic data. 18 rounds have run (round 19 is running now), 6 release packages (R218 to R223) have been built, with 64 regression checks for fixed bugs. Nothing has been tested on IONOS or production.

## Schedule

A check-in starts four times a day, at 05:31, 11:31, 17:31 and 23:31 IST. It runs every day from 21 December to 28 December 2026. A round takes about 2 to 3 hours. If a round is still running when the next check-in comes, it is allowed to finish first.

| Item | Detail |
| --- | --- |
| Started | 21 Dec 2026 (trial round 0, then round 1) |
| Planned end | 28 Dec 2026, last check-in 23:31 IST |
| End rule | The schedule does not stop after 28 Dec while any found bug is open |
| Current round | Round 19 on R223, started 11:31 IST on 25 Dec |
| Packages | Built about once a day, or sooner after substantial fixes, each with a full gate run |
| Interruptions | Container restarts on 23, 24 and 25 Dec stopped rounds, which then resumed where they stopped |

## How a round works

Each round runs the same 8 steps on the test server, with synthetic companies only.

1. **Check the test server.** The database, PHP, the web server and the private mail sandbox must be running.
2. **Random-user tester.** Six users each click through the app for about 250 steps. Between them they cover:
   - roles: owner, editor, viewer, stock keeper and admin;
   - Full and Guided mode;
   - light and dark themes;
   - phone, tablet and desktop widths.

   Every 40 steps, the tester checks that debits equal credits and runs the posting, order and inventory checks.
3. **Regression checks.** Every bug fixed so far (MR-01 to MR-64) is replayed to make sure it has not come back.
4. **Persona journeys.** A contractor and bookkeeper, a guided owner and a shop owner each do a month of real work. The results are checked against figures worked out by hand.
5. **Limits tier.** This tier pushes the app with:
   - a large company: 1,100 invoices, 450 bills and a 2,500-line bank statement;
   - a stock business;
   - a crawl of every menu, report and tab;
   - an edge-value test of every form;
   - 14 country setups, India, themes and payroll for every country.
6. **Premium journeys.** These do tasks in order: add an employee, then another; set up pay; then run, override, post and pay. They also try input that must be refused. Screen checks look for leftover tabs, unstyled controls and another country's wording.
7. **Accountant's review.** Screenshots of the trial balance, ageing, day book, pay runs and reports are read as an accountant would read them.
8. **Triage and fix.** Each finding is reproduced and real bugs are fixed. Each fix gets a regression check that fails on the old code and passes on the new code. About once a day the fixes become a package. Each package goes through the full gate (about 1,400 checks) before it is sent.

## What is covered

Every round covers all modules, both accounting modes, all roles and three themes.

| Area | Covered every round |
| --- | --- |
| Roles | Owner, admin, editor, viewer, stock keeper |
| Modes | Full Accounting and Guided |
| Themes | Light, Dark and System (following a light or dark device) |
| Screen widths | 390 (phone), 768 (tablet), 1366, 1440, 1920 |
| Modules | Receivables, Payables, Banking, General Ledger, Inventory, Payroll, Reports, Advanced Accounting, Settings, Document Intake |
| Canada | ON sole proprietor, BC partnership on cash basis, QC corporation (GST + QST, June year end, IFRS), AB non-profit |
| India | Proprietorship, partnership, LLP, private limited, section 8 company; CGST, SGST, IGST, TDS, GSTR-3B |
| Other countries | US (NY, TX), UK, Germany, France, Australia, New Zealand, Singapore, South Africa, UAE |
| Currencies | Home: CAD, USD, GBP, EUR, AUD, NZD, SGD, ZAR, AED, INR. Foreign: USD, EUR, GBP, JPY, MXN, INR and others, with exchange gains and losses |
| Payroll | Payroll for every country (gross pay, deductions, employer contributions, net pay); effective-dated changes; overrides; post, pay and reverse; Canadian CPP and EI recomputed |
| Inventory | FIFO, weighted average, LIFO (US GAAP only), counts, transfers, adjustments, write-downs, purchase and sales orders |
| Other | Year-end close, recurring entries, fixed assets, budgets, backup and restore, invoice PDF with accent colour, bank import and matching |

## What is not covered

All results come from a private test server. They do not prove how Tegh behaves on IONOS.

- **IONOS and production:** no package has been installed or tested on the IONOS host, and production records have not been touched. Nothing has been checked there: not the host settings, PHP and database versions, file permissions, cron, real HTTPS or real email delivery.
- **books-test.sraccountax.ca:** I have not logged in to it or tested it, as instructed.
- **Real data:** only synthetic companies and generated documents were used. No real customer books, bank statements or private PDFs.
- **Browsers:** Chromium only. Safari, Firefox, Edge and real phones were not used; phone and tablet sizes are emulated.
- **Outside services:** email goes to a local sandbox. No real payment gateway, government filing portal (CRA, GST portal) or bank feed was contacted.
- **Tax rules outside Canada and India:** each country's test company has its rates entered. Tegh's foreign tax rules and rates are not checked against official sources.
- **Quebec payroll:** Tegh does not support it, so only its refusal is tested.
- **Load:** one large company is timed with one user at a time. Many users working at once was not tested.
- **Accessibility:** contrast, labels and busy states are checked automatically. No person tested the app with a screen reader.

## Errors and bugs looked for

The checks look for 8 kinds of fault, from wrong figures to wording that does not fit the company.

| Kind | What is checked | Example found |
| --- | --- | --- |
| Accounting figures | Debits = credits; every account, party balance, P&L and balance sheet against figures summed independently; sub-ledgers tie to control accounts | Exchange losses shown as false unapplied credits in AR/AP ageing (LT-01) |
| Business rules | Input that must be refused is refused with a clear message (wrong period, negative values, duplicates, other currency) | A monthly pay run for 1-15 Dec was accepted (MR-25) |
| Task flows | A task done twice in a row, then edited, posted, paid and reversed, works each time | Add employee kept the saved employee on screen (MR-29) |
| Crashes and errors | No server error (5xx), no browser error, no screen stuck loading or left blank | Ageing cut-offs 30, 10, 90 threw an uncaught error (MR-06) |
| Security and isolation | No other company's data shown; viewers cannot write; restricted roles see no money figures | Stock keeper could see company totals (MR-20) |
| Broken text | No "undefined", "NaN", "[object Object]", "Invalid Date"; names with markup or script shown as text | No real faults found; faults planted on purpose to test the checks were all caught |
| Layout | No sideways scroll, no hidden amounts, aligned labels, no empty stretched cards, readable sizes | Amount column of Receivable Ageing off screen at 1440 (L-30) |
| Wording | Terms match the company's country and framework; no leftover Canadian or India terms | GST/HST and ASPE wording on UK and India companies (MR-31) |

## Fixes so far

Six packages have been built and sent. Each passed the full gate apart from the same 5 known failures listed under open items.

| Package | Date | What it fixed |
| --- | --- | --- |
| R223 | 25 Dec | All 32 findings of the R222 read-only audit (9 P0, 15 P1, 8 P2): repeat-last pay runs, posting accounts by date, full-year payroll register, Pay Run Register for every country, bank currency check, India inventory accounts, payroll suspension, reversal of a matched run, run numbers, duplicate employees, Stocked Items edit form, Product Activity wording (MR-33 to MR-64) |
| R222 | 25 Dec | Your report after round 18: sign-in flash, Add employee form, pay basis and rate, pay categories and percentages, effective-dated pay history, overrides, period must match frequency, tab strips removed, add product, country wording (MR-24 to MR-32); wide Receivable Ageing (L-30) |
| R221 | 24 Dec | Stock keepers no longer see money figures (MR-20); layout fixes L-18 to L-29 (empty cards, stretched frames, misaligned vendor form, overview counts) |
| R220 | 24 Dec | One payroll for every country; negative write-down gave a server error (LT-06); companies with 3-letter states failed (LT-07); invalid input patterns, LIFO wording, custom terms (MR-10 to MR-18); layout L-01 to L-17 and form fixes F-01 to F-04 |
| R219 | 22 Dec | False exchange credits in ageing (LT-01), ageing cut-off crash (LT-02), yen fractions accepted (LT-03), Canadian account names for other countries (LT-04), Ontario default outside Canada (LT-05) (MR-05 to MR-09) |
| R218 | 22 Dec | Report filter crash (MR-01), Create menu crash (MR-02), report stuck as loading (MR-03), duplicate bank posting risk (MR-04); Inventory as its own module; three inventory reports that opened Product Activity |

In total: 64 regression checks (MR-01 to MR-64), 7 limits findings (LT-01 to LT-07), 30 layout findings (L-01 to L-30) and 5 form findings (F-01 to F-05).

## Open items

One bug and five long-standing gate failures are open. The schedule will not end on 28 Dec until each is resolved or explained.

| Item | Since | Status |
| --- | --- | --- |
| MR-19: for a stock keeper, clicking Inventory in the sidebar times out in the test | R221 | Fails on R222 and R223; under investigation |
| DI-SCAN, DD-01, RT-04, BT-05, UI-01 | R216 or earlier | Fail in every full gate since R216; not caused by these releases; not yet triaged |
| Round 19 | 25 Dec, 11:31 IST | Running on R223; its findings will be triaged when it ends |
| IONOS acceptance | — | Not started; needs your separate authorization |

All evidence is in beta-gate-evidence/continuous-testing on branch claude/invoice-credit-debit-audit-e2y8wc: results, screenshots, patches and tools for every round. The full log is in LOG.md.
