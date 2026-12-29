# R241 defects

## V-77: the new dashboard formats rupees with Western grouping (existing; found 29 Dec 2026 while checking the Stage 5 demo)
- **Where:**
  - `assets/tegh-dashboard-r177.js`: `fmt()` uses `Intl.NumberFormat('en-CA', …)`.
  - `assets/tegh-charts-r177.js`: `setCurrency()` uses `en-CA`, and `moneyShort()` only knows k and M.
- **Who sees it:** India-edition companies that switch on the new dashboard (Site & Release Settings › New Dashboard), and the Client Dashboard Demo in India.
- **Symptom:**
  - **Figures:** ₹2,892,600 instead of ₹28,92,600.
  - **Chart axes:** ₹2.9M instead of ₹29L, and ₹25M instead of ₹2.5Cr.
  - Every other screen uses en-IN for India-edition companies (`numberLocale()`).
- **Reproduced:**
  - `tegh-src/tests/v77-inr-format.test.mjs` on the R240 asset gives 6 of 13 checks failing.
  - The demo screenshot `stage5/demo/demo-0-1440.png` shows ₹2,892,600.
- **Fix (R241, bug-fix release separate from Stage 5):**
  - The dashboard's money formatter and the charts' currency formatter use `en-IN` for INR.
  - Chart short labels for INR use L (lakh) and Cr (crore).
  - Every other currency keeps its exact output.
- **Verified so far:**
  - The same test now passes 13 of 13 (CAD and EUR unchanged).
  - A browser check after the R241 install and the R241 round are still to come.

### V-77 widened (29 Dec 2026, 10:40 IST, browser check on the gate before the R241 round)
The first fix covered only the new dashboard's own files. The browser check on an Indian company (IN4, INR) with the new
dashboard on still showed ₹288,500.00 on the cards and in the activity feed. The rest of the app had the same fault:
- the portal used Indian grouping only when `numberLocale()` said India Edition;
- the dashboard cards (Vite bundle `index-BsxPiq85-v2817.js`), feed, Client Viewing Link page, cash forecast and PDF
  statement review hard-coded `en-CA` (the statement review also always showed "$");
- server-written text (invoice emails, Tegh noticed, collection reminders, TDS and validation messages, Report Builder
  filters) used `number_format`, so it read "INR 288,500.00";
- the invoice reader only looked for Western-grouped amounts on the page.

**Fix:** every rupee amount now uses Indian grouping: portal `money()`, the forecast axis, all six assets, a new server
helper `tegh_amount_text()` used at each server call site, and an extra Indian-grouped match in the invoice reader.
Every other currency keeps its exact earlier text.

**Tests:**
- `tegh-src/tests/v77-inr-format.test.mjs`: 32 checks, all pass; 9 fail on the R240 files.
- `tegh-src/server/tests/amount-text.test.php`: 1,045 checks. Two mutations (INR branch removed, groups of 3) each fail 6.
- PHPStan level 4: no errors. Portal tests and typecheck: clean.

**Checked on the gate with the R241 files** (local test server, not IONOS):
- IN4 dashboard at 1440 and 390 px: ₹2,88,500.00, ₹2,48,500.00 and ₹3,39,890.00; axes ₹1L–₹4L; no Western-grouped
  rupee text left; 0 script errors.
- India demo: ₹28,92,600 with ₹24L–₹32L axes.
- Canadian company unchanged: $53,596,820.06 with $M axes.
- API: IN4 insights say "INR 2,48,500.00"; Canadian insights unchanged.

Remaining: full round r241a.

### V-77 verified (29 Dec 2026, 11:56 IST)
Round r241a on R241: 1,414 PASS / 0 FAIL, every suite identical to R240, crawl 0 new findings, 37 runtime steps in both DBs.
See RESULT.md. Status: closed.

## CI-1: the secret-scan push check has failed since Stage 5 (found 29 Dec 2026, 12:05 IST, while checking CI for R241)
Stage 5 (commit f533ea6) rewrote tools/secret-scan.py to take a directory argument for release packages. The workflow
(.github/workflows/secret-scan.yml) runs it with no argument, so every push since then crashed with IndexError and the check
was red (f533ea6 through badb02d). The rewrite also dropped the test-server password and mail-helper rules, the
`secret-scan: allow` marker and the non-zero exit on a finding, so it could not have failed a push even when it ran.
I missed it because I ran the scanner only on packages and did not read the CI result for the Stage 5 commits.
Not in any release package: tooling only, the app is unchanged.

Fix: one script with both modes. With no argument it scans the files git tracks (CI); with a directory it scans a package.
It keeps every rule from both versions and the allow marker, and exits 1 on any finding.
Checks: repository 4,162 files, 0 findings, exit 0; R241 package 445 files, 0 findings; a planted file with a test-style
password, a config secret and a GitHub-style token gives 3 findings and exit 1, and its `secret-scan: allow` line is skipped.
