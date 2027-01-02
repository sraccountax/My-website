# R254 (Stage B: V-89, V-93, V-94): round r254a, 2 Jan 2027

- Package: Tegh-test-r254.zip (test package, never shipped), sha256 ca586bd1d6858fdd641a1a7f07dd0ebeb2b9b04054fb4f2f4d368ab172d57679,
  token 5990-r254-v89. Source: commit e2f72e7.
- Run: 00:09 to 01:48 IST on both servers (round-both.sh). All checks ran on the gate and gate2 test servers, not on IONOS.

## Results
- Gate: **1,413 PASS, 14 INFO, 0 FAIL** (`gate1-r254a/summary.json`). Every area has the same counts as R253b.
- Gate2 crawl: 0 server errors after seeding and during crawls; V58 80/80 (`gate2-r254a/round.log`).
- Crawl findings: 2 "layout: misaligned" warnings on the Add Company screen (route `company-create`) in 12 of 16 runs.
  R253b had the same warnings; I missed them when I read that round as clean. They are **V-95**.

## V-95: six screens opened by route lost styles in the L5 fold
- **What the user saw:** on Add Company, the whole form sat in a column about 250 px wide, with the summary panel over it
  and the Create button stretched to full height (`stageA/a4/evidence/v95/company-create-r254a.png`). A fresh browser
  session showed the same, so it was not left over from an earlier crawl step.
- **Cause:** L5 (1 Jan) moved override rules into `tegh-stack`, where a more specific rule can beat them. The fold probe
  proved each move on the **menu** screens and panels. Screens that open only by route (deep link) were never probed.
  On Add Company, `.r182-co-form { display: block }` now lost to the `.r22-form-grid` three-column grid.
- **Audit of every route screen:** the pre-L5 sheets (commit 99e33ff) were compared with the installed sheets on the 43
  route-only screens, back to back, at 6 setups (`stageA/a4/tools/v95-pair.sh`, `evidence/v95/diff-pre-vs-installed.txt`).
  Then the L5 fold probe ran over those screens at 8 setups (`tools/fold-probe-routes.mjs`, `tools/v95-fold.sh`). It
  named 6 more units besides the form rule:
  - Add Company: the hidden accounting-basis select (`position: absolute`);
  - Bank Transactions: filter fields (min-width 0 became 132 px, one select capped at 360 px);
  - Account Access: table cells stopped wrapping long words;
  - dark mode: the Preferences preview background, dashboard tiles and the invoice template preview text.
- **Fix:** the 7 rules are back in `tegh-overrides.stack` of their sheets. No rule text changed.
  `tests/styles-pinned-overrides.json` lists them, and `styles-layers.test.mjs` now fails if one leaves the overrides
  layer (checked: it fails with the old `tegh-r182.css`).
- **Proof** (02:29 to 02:43 IST, `tools/v95-fixpair.sh`, `evidence/v95/diff-fixed-vs-pre.txt`): fixed sheets against
  pre-L5 sheets on the 43 route screens at light 1440, dark 1440, light 390, light 768 and UK light 1440. The only
  differences left are the two known ones: a random SVG clip-path id on the client dashboard demo, and the top bar's auto
  margin (which also moves between two identical runs). UK skips the Canada-only screens on both sides.
- Unit tests pass. Round r254b runs the whole gate and crawl on the fixed sheets.

## Round r254b (package `Tegh-test-r254b.zip`, commit ae30ecb, 02:45 to 04:23 IST, gate and gate2 test servers)
Package sha256 `4db6bd7a9d459c5fa1a61d59c301ed9d1b76a001d8baeeeb68b31f2a4568c898`, token `5990-r254b-v95`. Built and
kept in /srv; not shipped.
- **Gate:** 1,413 PASS, 14 INFO, 0 FAIL. The per-area counts are identical to r254a (`gate1-r254b/summary.json`).
- **gate2:** file manifest 505/505 OK; 0 server errors after seeding and 0 during crawls; V58 repro 80/80 (HTTP 201).
- **Crawl:** 16 setups, 77 to 159 screens each, **0 findings** (`gate2-r254b/findings/`). The Add Company
  "misaligned" warnings from r253b and r254a are gone.
- **Q7 screenshots / Q8 accessibility** (04:23 to 04:39 IST, `stageA/a4/tools/q78-round.sh`): 56 menu screens at 5
  setups. Q8: 0 rules violated, light and dark. Q7 against the R252 reference (from before the L5 fold): 55 or 56 screens
  the same or under the noise threshold per setup. The Day Book differs at 3 widths, and only in document numbers on
  same-date rows: the seed numbers documents in creation order, which changes between rounds (same rows, amounts and
  layout). Not a defect.
- **V-89 company rebuilt** (42,900 invoices, 230,529 lines, debits equal credits). Browser run on the installed r254b
  scripts: no page errors and no server errors.

  | Company | Open | Return button ready | Lines returned |
  |---|---|---|---|
  | 42,900 invoices | 6.2 s (8.7 s before) | 7.8 s (12.2 s before) | INV-2099-9: 3 and 2 available, $4,289.68 = open balance |
  | Limits L1 | 1.9 s | 2.5 s | INV-2099: same lines and total |

## Dashboard memory on large companies (commit cfba72a; CLI on the gate and gate2 test servers)
Measured with `stageB/v89/tools/mem/` against a copy of the installed `api/` folder (reads only).
- The balance sheet reclassification held every invoice row and the whole subledger built from it at once. The rows are
  now released as they are read, and the receivables ledger is freed before payables: **144 MB to 88 MB**.
- The forecast read every open invoice with `SELECT i.*`, including the template and customer snapshot JSON it never
  uses. It now names its 12 columns: **dashboard 169 MB to 113 MB** on the 42,900-invoice company (limit 256 MB).
- **Same results:** full AR and AP subledger output identical on 65 companies; dashboard output (which hashes every
  forecast event) identical on all 188 companies of both servers. Server tests and PHPStan pass.
- Package `Tegh-test-r254c.zip` (sha256 `9172aad0d136b2aac2289734ca9182e837d299b9a83e2453dae007f54f1276b2`, in /srv,
  not shipped) started round r254c at 04:53 IST.

## Round r254c (2 Jan, 04:53 to 06:31 IST) — test servers gate and gate2, not IONOS

- **Gate:** 1,413 PASS, 14 INFO, 0 FAIL; every area identical to r254b (`gate1-r254c/summary.json`).
- **gate2:** 0 server errors after seeding and during crawls, V58 80/80. Crawl of 16 setups: 0 findings
  (`gate2-r254c/findings/`).
- **42,900-invoice company rebuilt** on the r254c install (230,529 lines, debits minus credits 0). Measured on gate2:

  | Request (through the web server) | r254a/b | r254c |
  |---|---|---|
  | Dashboard | 200, about 12 s | 200, 9.2 s |
  | Balance sheet | 200, about 5 s | 200, 3.9 s |
  | Profit and loss | 200, 1.4 s | 200, 0.8 s |
  | Trial balance | 200, 3.0 s | 200, 1.5 s |
  | `/api/workspace` | 200, about 6 s | 200, 4.2 s, 40.8 MB |

  Peak memory of the installed code (harness `stageB/v89/tools/mem/`, same code as the server): dashboard
  **112.5 MB**, balance sheet reclassification **87.7 MB**; the limit is 256 MB. No "Allowed memory" errors in the log.
- **Browser** (`stageB/v89/evidence/ui-v89-r254c`, `ui-l1-r254c`): 42,900 invoices open in 5.6 s (6.2 s in r254b),
  Return button ready 5.0 s (7.8 s); "Return items from INV-2100-9" loaded lines with 3 and 2 available, total
  $4,289.68, equal to the database balance. Limits L1 opens in 1.7 s. No page or server errors.
