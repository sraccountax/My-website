# R237 (on R236): defects

| ID | Where | Actual (R236 and earlier) | Cause | Fix | Evidence | Status |
|---|---|---|---|---|---|---|
| V-75 | Splitting a tax-inclusive amount into net and tax: Canadian GST/HST + PST split (`api/accounting.php` calculate_tax_components), multi-component tax codes (`api/tax_codes_r137.php` tax_code_compute), and the browser previews (purchase tax-code field, bank tax options, accounting note PDF) | For amounts above about 90 million the net could be one cent too high and the tax one cent too low (1 in 200,000 random GST/PST splits: 659,751,589.85 at 13 % + 5.061 %; 1 in 100,000 tax-code splits: 296,691,438.97 at 6.047 %); totals always balanced | amount × 100000 was divided as a float, exact only up to 2^53; the browser also rounded negative halves toward +∞ (Math.round) where the server rounds away from zero | R237: exact whole-number division on the server (half away from zero) and a BigInt helper `inclusiveNetCents` in the browser; below 2^53 the server results are unchanged | `tegh-src/server/tests/tax-components*.{php,py}` (200,000 cases; before 1 differs, after 0), `tax-code-compute*` (100,000; before 1, after 0), `tegh-src/tests/money.test.mjs` (20,000 random browser cases against exact arithmetic, 0 failures) | Fixed in R237 (verified) |

## Round r237a (28 Dec, 21:11–22:49 IST), ZIP sha256 35bdad19…
- **First server gate:** 1,400 pass, 14 info and 0 fail across all suites. Every one of the 118 suites gives the same result as R236 (`/srv/gate/ev-r236b`). The clock was pinned to DB 2026-10-01.
- **gate2:** fresh install, seeding and the four-at-a-time crawl gave 0 server errors. V-58 check: 80 of 80 concurrent credit notes were accepted.
- **Crawl against r236a:** 2,458 screens each; findings went from 102 to 101 and there were no new findings.
  - The one finding that went away is a "slow screen" timing on Collections (owner, side menu, light, 768, Canada). Collections is one of the six slow screens on the speed list, and it sits right at the limit.
  - Controls went from 117,530 to 117,938; the extra controls come from data added by earlier rounds, as seen before.
- **Open defects:** none. R237 is ready on request (not shipped).
