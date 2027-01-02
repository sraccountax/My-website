# R226 defect register (round 21 crawl, 26 Dec 2026 IST)

Source: the round 21 inventory crawl on R225.
- Configurations: 16 (15 required plus a UK company asked for Guided).
- Coverage: 131 screens, 12,188 controls. The crawl reached 26 more screens than round 20.
- Findings: 129 raw findings across all configurations, reviewed one by one against their screenshots.

Every fix has a regression in `tools/monkey/regress-r226.mjs`. Each check was run against the R225 files (`OLD=1` serves them to the browser) and failed, then against R226 and passed:
- `regress-r226-on-r225.json`: 0/8
- `regress-r226-on-r226.json`: 8/8

| ID | Where | Expected | Actual on R225 | Root cause | Fix (R226) | Regression | Status |
|---|---|---|---|---|---|---|---|
| V-46 | Company Details, company outside Canada | Country-neutral tax labels | "Registered for GST/HST", "GST/HST Number", a GST/HST rate field and "GST/HST and PST are calculated separately" on a UK and an India company | The labels were written for Canada; only the tax guide below them followed the country | The labels follow the Country field. Outside Canada they read "Registered to charge sales tax, VAT or GST" and "Tax registration number"; the GST/HST rate and PST fields are hidden. Canada is unchanged | MR-89 | FIXED |
| V-47 | Account & Access › Company Access | Values wrap between words | The Mode column showed "Standar / d" on every row at 1440 px | A theme rule set `overflow-wrap:anywhere !important` on all text cells, which also shrinks a column's minimum width | On this table, cells use `overflow-wrap:break-word`: long values still wrap, short words stay whole | MR-93 | FIXED |
| V-48 | Help Centre heading band | Readable text | The small heading, sentence and search label were dark brown on copper: 1.1:1 to 2.1:1 | The R203 theme gave them graphite / secondary ink on the copper fill | They use the on-copper ink: 7:1 in light mode, 5.1:1 in dark mode | MR-91 | FIXED |
| V-49 | India edition › Payroll pages | One page per menu item (owner rule U6) | One "Payroll" page with Pay runs / Salary structures / Registers tabs repeating the menu | An older tabbed page | Each page has its own title and route (`india-payroll-runs`, `-structures`, `-registers`); the tab row is removed. A reload keeps the page | MR-92 | FIXED |
| V-50 | New Expense Voucher | The boxes in a row line up | The "(net, before tax)" note between the label and the box pushed the Amount box 26 px below Amount Entry and Expense Category | The note was placed above the input | The note sits under the box, like other field notes | MR-94 | FIXED |
| V-51 | Bank Transactions filters | Labels above boxes, no overlap | At 768 px the search box was 83 px wide; From, To and Bank Account had inline labels beside stacked ones; buttons were scattered. At 1440 px Bank Account overlapped Category | Mixed inline (`r26-inline-field`) and stacked labels in a wrapping flex row | One grid: every label above its box, the search spans two columns, and Apply / Clear / Refresh newest sit together on one row | MR-95 | FIXED |
| V-52 | Tegh Native Intelligence, phone | Space between the value and the button | "Not checked" and Check Local Storage touched | Both were inline in one bold element | They wrap with a gap | MR-96 | FIXED |
| V-53 | Audit History › Run integrity check | The check is recorded and the page redraws | Browser error "The workspace changed while this request was loading" | The POST that records the check ran in parallel with the audit-list read. The POST invalidates cached reads, so the read was discarded and the click handler had no error handling | The check is recorded first, then the list and results are read. Errors show a message and the button is disabled while the check runs. The regression delays the list response by 1.5 s so the race happens every time | MR-90 | FIXED |
| V-54 | Account & Access, phone | Cards use the full width | The Company Access card used 228 of 347 px (8 of 12 columns). The crawler did not flag this; it was found while checking V-47 | The desktop column span applied at phone width | Below 760 px each card spans the full row | MR-96 | FIXED |

## Reviewed and not defects
| Finding (count) | Why it is not a defect |
|---|---|
| "TDS" on Account & Access (14) | Part of test company names ("IN6 TDS my3caux9"). |
| "GST/HST" on Add Company (3) | The new-company form starts on Canada and changes its wording when another country is chosen. |
| "GST/HST" on the Client Dashboard Demo (3) | A fixed Canadian sample company, labelled "Demo · sample figures". |
| Oversized checkbox on Appearance / India Masters (17) | Radio cards and a switch. The detector measured the label row. |
| Misaligned: Accounting Basis on Add Company (13), Show on Opening Trial Balance (11) | A two-choice control and a short select beside wide fields. Their positions are aligned. |
| Empty: Help Centre "All Questions" (13), module pages at 768 px (2), Native Intelligence card at 390 px (2) | An accordion list and summary cards. Their content fills the card width. |
| Empty (no data yet): Match and Post, Tax Code Report, Agent Center (17) | No unmatched lines or tax codes on those companies. |
| Mode not applied, UK company asked for Guided (1) | Intended: Guided mode is for Canadian companies only (G-21). |
| "Not available: India masters…" toast on Add Company | The crawler opened the India Masters route on a Canadian company. The toast is the correct refusal. |

## Gate 1 on the first R226 ZIP (sha256 e098743c…, 26 Dec 07:38–09:15 IST)
Result: 764 pass, 5 failures. Each failure was triaged and none was waived.

| ID | Test | What happened | Root cause | Action | After | Status |
|---|---|---|---|---|---|---|
| V-55 | 74-r196 UI-02 / UI-03 (India Payroll Set-up) | The added employee did not appear; the page showed "The workspace changed while this request was loading". 1 failure in 5 runs alone, and in the gate | Typing in the employee form schedules a pay preview 350 ms later. It is a calculation, but it is sent as a POST, and every POST invalidates the screen's reads. When it fired after Save, the employee-list read was thrown away. Reproduced every time by delaying the list read 1.5 s | The preview is treated as a read (no invalidation), and Save cancels a pending preview. App change, so the ZIP was rebuilt (sha256 3238223e…) | Delayed 1.5 s and 3 s: 7/7. `74-r196.mjs` now takes `DELAY_RE` / `DELAY_MS` | FIXED |
| G-07 | 36-monitor MO-01 | Two "No successful backup" emails where one was expected | Test host only: PHP-FPM runs on the pinned clock (2 Oct) and the CLI cron on the real clock (26 Dec). A request's opportunistic sweep and cron() ran in the same second, and each saw the other's lastSentAt as 85 days old. With one clock, as on a real host, the throttle (flock) allows one email | Test: the request sweeps are held off for the suite's length (stamp dated a day ahead, restored at the end) | 10/10 twice | FIXED (test) |
| G-08 | 36-monitor MO-08, on a rerun only | "patterns found /sess\|csrf/i" | The pattern matched the setting name `app.session_hours` in a "Security settings changed" alert left by the earlier run. That is not a session token | Pattern narrowed to PHPSESSID / session id, token or key / csrf | 10/10 twice | FIXED (test) |
| G-09 | 71-r193 UI-02 | The test expected "not available for India" and a note that does not mention Canada | Intended change: R225 G-21 (owner, 26 Dec). The toast and note now read "Guided mode is for Canadian companies. India companies use Full Accounting." | Expectation updated to the owner's wording; the mode, the disabled button and the Canadian switch are still checked | 7/7 | FIXED (test) |
| G-10 | vol P-01 (report output) | gl-account-ledger took 6.6 s in the gate | Contention: as in R224 G-02, it ran while the volume seed was writing | None in app | Alone: 676 ms, 9/9 | EXPLAINED |

Open after gate 1 (not in this ZIP):

| ID | Where | Expected | Actual | Root cause | Fix | Retest | Status |
|---|---|---|---|---|---|---|---|
| V-56 | Server log during India pay runs | No PHP warnings | `india_payroll_in5.php` line 281: "Undefined array key amountCents" for every structure line without a fixed amount (percent and rule lines). Results are correct (UI-03 figures pass) | The line read `$l['amountCents']` directly | `?? null` (same value, no warning). In the work copy for the next package; not in this ZIP | Next package: check the error log after 74-r196 | FIXED in ZIP 6442e0cf (retest: the error log after 74-r196 in gate 3) |

## Gate 2 on ZIP 3238223e (26 Dec 09:47–11:24 IST): 765 pass, 1 failure

| ID | Test | What happened | Root cause | Fix | Regression | Status |
|---|---|---|---|---|---|---|
| V-57 | vol P-01 (report outputs on the volume company) | GL Account Report 34.2 s and Bank General Ledger 32.2 s right after the volume seed. Earlier: R224 45.7 s, R226 gate 1 6.6 s. Later the same calls take 0.4–0.7 s | The ledger loader took voucher numbers, modules and payment partners from grouped derived tables covering all of the company's vouchers and payments. They are fast only when MariaDB builds a key on them. Shown by turning that off (`derived_with_keys=off`): GL Account Report 79 s, General Ledger Detail 25 s. Ruled out: concurrent seeding (check-vol starts after the seeds), a cold buffer pool (1.6 s after a restart), stale row counts, purge lag and open transactions (sampled: history length 0–23, no old transaction). The gate's slow runs spent 31 s inside this single query | Per-journal lookups through `vouchers_journal_fk` and `party_payments_journal_fk`, and a direct join on the unique `vouchers_company_source_uq`. The grouped derived tables are removed from both ledger queries. The Bank General Ledger uses the same loader | P-02 (`vol/check-nokeys.mjs`, run by 29-r161): every report definition with `derived_with_keys=off`. Before: 25 s and 79 s (FAIL). After: under 0.7 s (PASS, twice). The output of four reports is identical row for row (`v57/output-equivalence.json`) | FIXED in ZIP 6442e0cf |

The R224 note G-02 ("contention") and the R226 gate 1 note G-10 are withdrawn. The cause was V-57.

## Gate 3 on ZIP 6442e0cf: stopped, invalid (test host)
| ID | What happened | Cause | Action | Status |
|---|---|---|---|---|
| G-11 | IN-10, IN-11, IN-12 and IN-20 (brief and "who to chase") failed by one day ("62 days", "up / down from 30 days ago") | The test clock had been pinned at 23:20 IST on 25 Dec to 1 Oct 12:00 Toronto. About 12 hours later (11:30 IST, 26 Dec) the pinned Toronto date passed midnight into 2 Oct during the gate, while the expected figures are for 1 Oct | Gate stopped. `gate-run.sh` now re-pins the clock at its start. Gate 4 started on the same ZIP at 11:35 IST | FIXED (test host) |

## Gate 4 on ZIP 6442e0cf (26 Dec 11:35–13:20 IST): 765 pass, 2 failures
- **V-56:** confirmed fixed. No "amountCents" warning in the error log after the India payroll suites.
- **V-57 is still OPEN.** P-01 and the new P-02 both failed on the GL Account Report alone: 32.5 s and 32.9 s.
  - General Ledger Detail is now fast in both checks (0.5–0.7 s). It was 25 s with derived keys off, so the first fix holds for that report.
  - The account-filtered ledger still has a second cause. Its time is consistent at 32–34 s in every slow run.
  - Ruled out since gate 2:
    - stale statistics: rebuilt to their pre-seed values, the plan stays fast (0.5 s);
    - the accounting-notes join: the volume company has no notes;
    - column type mismatches.
  - The statistics were last recalculated after P-01 had run, so at P-01 the optimizer was working from figures taken before the seed.
  - Next: a partial gate (suites 01–29) with the MariaDB slow-query log recording the actual plan of any statement over 5 s.
- **Round 21 stays open. R226 is not shipped.**

### V-57, second cause: found with the slow-query log (partial gate, 26 Dec 13:00–13:45 IST)
- **What the log showed.** The slow statements were the GL Account and Bank General Ledger queries: 35–50 s, examining 24–43 million rows. Their plans joined `party_payments` by `party_payments_company_type_date_idx` (2,079 rows read per line) and `invoices` by `invoices_company_number_uq` (2,874 per line), instead of the primary key. The statistics had been sampled during the import, so the optimizer took the company index to be as selective as the primary key.
- **Proof.** Forcing those two indexes on the current query reproduces it: 34.2 s, against 0.4 s with the primary key.
- **Fix.** All 11 id-keyed joins in the ledger and Day Book queries name `FORCE INDEX (PRIMARY)`. Every install has a primary key on `id` for these tables.
- **Output.** Identical to R224, row for row (`v57/output-equivalence-vs-r224.json`): General Ledger Detail, GL Account, Bank General Ledger, Day Book.
- **Regression P-03** (`vol/check-plan.mjs`): the captured SQL and its plan must use PRIMARY for each document join. It fails on ZIP 6442e0cf and passes on the fix. P-02 still passes.
- **Status.** FIXED in ZIP 791fb886. Gate 5 runs next.

## Gate 5 on ZIP 791fb886 (restarted after a container restart, 26 Dec 14:25–16:10 IST): 766 pass, 2 failures
- **GL Account Report: fixed.** 0.96 s right after the import (it was 32–50 s). P-03 passed.
- **Bank General Ledger: 125 s** in both P-01 and P-02. This was the **third V-57 cause**:
  - The per-journal voucher lookup `(SELECT MIN(voucher_number) FROM vouchers v1 WHERE v1.journal_entry_id=je.id AND v1.company_id=je.company_id)` could be run through a company-prefix index (serial, number or date). It then read every voucher of the company for each line, three times per line.
  - Forcing `vouchers_company_serial_uq` on the Bank General Ledger query reproduces it: 253 s, against 0.28 s.
- **Fix.**
  - The company check in that lookup is written as `CONCAT(v1.company_id,'')=je.company_id`, so no company index is usable. The journal index (created by the `vouchers_journal_fk` foreign key) is the only option, and company isolation is kept.
  - The source voucher join names `vouchers_company_source_uq` only when the database has that index. `tegh_r226_index_hint()` checks once per request, because `schema.sql` creates the name but older migrated installs may not have it.
- **Output.** Identical to R224 for General Ledger Detail, GL Account, Bank General Ledger and Day Book (`v57/output-equivalence-vs-r224-part3.json`).
- **Regression P-03, extended.** The voucher lookups must leave no company index usable, and the source join must use the unique source index. It fails on ZIP 791fb886 and passes on the fix. P-02 still passes.
- **Gate harness.** Every gate now records a slow-query log with plans (`ev/slow-queries.log`), so a slow statement's plan is captured the first time.
- **Status.** FIXED in ZIP 1df7a1c5. Gate 6 runs next. Round 21 stays open until gate 6 is clean.

## Gate 6 on ZIP 1df7a1c5 (26 Dec 15:15–16:30 IST): PASSED
- **Tally:** 790 pass, 0 fail, 8 info (the same 8 information notes as earlier gates).
- **Container restart:** the container restarted during the last API suite, 91-r203-ui. All earlier suites had finished with no failures, and the database and results survived. I re-ran 91-r203-ui, then the e2e, R144 journeys and tally on the same state (`tools/finish6.sh`).
- **V-57 checks:** P-01, P-02 and P-03 pass. Right after the volume import, GL Account took 978 ms and Bank General Ledger 446 ms; they had taken 32–125 s.
- **Slow-query log:** 0 statements over 5 s.
- **V-56:** no warnings in the error log.

**Round 21: PASSED.**
- Every defect found this round is fixed and retested: V-46 to V-57.
- Every test-host issue is fixed: G-07 to G-11.
- R226 ships as ZIP `1df7a1c5e762ac390f224f937b7bd6e6ce855986bccdd3514c0729d75a8d7f58`.
