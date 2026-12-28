# R238 (on R237): defects

| ID | Where | Actual (R237 and earlier) | Cause | Fix | Evidence | Status |
|---|---|---|---|---|---|---|
| V-76 | Banking → Upload Statement, with a PDF in the Scotiabank Business Account or ScotiaLine for business layout. The original Statement import screen (PDF or Excel) had the same problem, but nothing in the app opens it. | The page was replaced by the R211 copy of the app: the sidebar went from 72 entries to 14, the upload form disappeared, the company changed (to "Limits L1" in the repro), and nothing was imported. The user could carry on in outdated R211 screens against the current server. | The bank-specific PDF reader (`pdfStatementImport-…-v211.js`) and the spreadsheet reader imported their one helper from `index-BsxPiq85-v211.js`, the R211 main module. Loading that module runs `createRoot(#root).render(…)`, which starts a second app. | R238: both readers import the helper from the main module the page already runs (`index-BsxPiq85-v2817.js?v=<release token>`, the same module instance, so it is not run again). The converter and the main module load the readers under the release token. The R211 module is removed. The reading code is unchanged. | `v76/` holds a synthetic "Business Account" PDF made by `mkpdf.mjs` (synthetic data only) and four probes. On R237, `repro-modal.mjs` shows the replaced app (screenshot `r237-upload-replaced-by-r211-app.png`, and `index-BsxPiq85-v211.js?v=212` requested). On R238 the app stays (72 sidebar entries, converter open, no R211 request). For this synthetic layout the converter window shows "No transaction rows could be read from this PDF". `direct.mjs` calls the reader directly (0.3 s, the same message). `helper.mjs` shows the helper from the current module loads the Excel library. Writes were blocked in every probe. Not checked: a successful parse of a real Scotiabank PDF, because no real statement file is used (owner rule). The parsing code is byte-identical to R237. | Fixed in R238 (verified) |

## How it was found
While checking which add-on scripts could be deleted (P7), every asset was traced to the code that loads it. The two readers turned out to load the R211 main module. The browser probes then showed that real users reach this through Upload Statement.

## Test-harness gap G-45 (found in round r238a)
- **What failed:** DEL-01 (R158 suite) gave "fetch failed". None of its requests reached the server: the access log shows DEL-02's delete at 18:35:41 UTC and nothing from DEL-01.
- **Root cause:**
  - Apache closes idle kept-alive connections after 5 s (`KeepAliveTimeout 5`), and Node's fetch normally closes its own copy first, after 4 s.
  - The suite's `sql()` helper blocks Node's event loop: it runs the MySQL command line synchronously. DEL-01 runs it for every company table.
  - Under load that block lasted longer than 5 s. Node's 4 s close never ran, and the next request went out on a connection Apache had already closed: `UND_ERR_SOCKET`, "other side closed".
  - My PHPStan run during the round added to the load. Heavy jobs no longer run during a round.
- **Reproduced:** a request, a 6 s synchronous block, then a request. The old client failed (`UND_ERR_SOCKET`); the fixed client retried once and passed 3 of 3.
- **Fix:** `tools/lib.mjs` `S.call` retries a request once when fetch fails with UND_ERR_SOCKET, ECONNRESET, EPIPE or "other side closed", and logs the retry. A refused connection (server down) is not retried. Browsers retry the same case.
- **Rerun:** the R158 suite passes on the same R238 install: DEL-01 to DEL-04 all PASS (`gate1-r238a/r158-rerun-g45.json`).

## Round r238a (28 Dec 23:52 to 29 Dec 01:36 IST), ZIP sha256 dd3ea8f1…
- **First server:**
  - 1,399 pass, 14 info and 1 fail (DEL-01, G-45). After the G-45 fix and the R158 rerun: 1,400 pass and 0 fail.
  - Every other suite gives the same result as R237 (`ev-r237a`). The clock was pinned to DB 2026-10-01.
- **gate2:**
  - Fresh install, seeding and the four-at-a-time crawl gave 0 server errors.
  - V-58 check: 80 of 80 concurrent credit notes accepted.
- **Crawl against r237a:**
  - 2,458 screens each and no findings gone.
  - 15 new "slow screen" findings (8–13 s) in 6 configurations, all crawled between 18:24 and 18:53 UTC. That overlaps my PHPStan run and the busiest part of the first-server tests.
  - R238 changes only how the statement readers load, so it cannot slow these screens. To check, Q9 was re-timed on the idle machine (`q9/`): 56 screens, median 422 ms, the same as the baseline. All 15 flagged screens were at normal speed.
  - Customer Ledgers was over budget in the 3-open pass (2,567 ms). Over 7 opens its median is 1,823 ms (baseline 1,876 ms, budget 2,345 ms), so it is within budget.
- **V-76 on the fresh R238 install:** the app stays, no R211 file is on the server or requested, and the converter shows its message (`v76/r238a-fresh-install.png`).
- **`tools/asset-imports-check.py`:** 0 findings on R238.
- **Open defects:** none. R238 is ready on request (not shipped).
